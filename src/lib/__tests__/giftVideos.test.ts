import { isShareCancel, removeChildGiftVideos } from "@/lib/giftVideos";

const storage = vi.hoisted(() => ({
  pages: [] as { name: string; id: string | null }[][],
  removeKeeps: false,
  listCalls: 0,
  removed: [] as string[][],
}));

vi.mock("@capacitor/core", () => ({ Capacitor: { isNativePlatform: () => false } }));
vi.mock("@capacitor/filesystem", () => ({ Filesystem: {}, Directory: {} }));
vi.mock("@capacitor/share", () => ({ Share: {} }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    storage: {
      from: () => ({
        list: async () => {
          storage.listCalls += 1;
          return { data: storage.pages[0] ?? [], error: null };
        },
        remove: async (paths: string[]) => {
          storage.removed.push(paths);
          if (storage.removeKeeps) return { data: [], error: null };
          storage.pages.shift();
          return { data: paths.map((name) => ({ name })), error: null };
        },
      }),
    },
  },
}));

beforeEach(() => {
  storage.pages = [];
  storage.removeKeeps = false;
  storage.listCalls = 0;
  storage.removed = [];
});

describe("removeChildGiftVideos", () => {
  it("removes every page under the child's folder and skips folder placeholders", async () => {
    storage.pages = [
      [{ name: "g1.mp4", id: "1" }, { name: ".emptyFolderPlaceholder", id: null }],
      [{ name: "g2.webm", id: "2" }],
    ];
    await removeChildGiftVideos("owner", "child");
    expect(storage.removed).toEqual([["owner/child/g1.mp4"], ["owner/child/g2.webm"]]);
  });

  it("does nothing for a child with no videos", async () => {
    await removeChildGiftVideos("owner", "child");
    expect(storage.removed).toEqual([]);
    expect(storage.listCalls).toBe(1);
  });

  it("stops at once when a removal is silently skipped", async () => {
    storage.pages = [[{ name: "g1.mp4", id: "1" }]];
    storage.removeKeeps = true;
    await expect(removeChildGiftVideos("owner", "child")).rejects.toThrow(/Removed 0 of 1/);
    expect(storage.listCalls).toBe(1);
  });
});

describe("isShareCancel", () => {
  it("tells a closed share sheet from a real failure", () => {
    expect(isShareCancel(new Error("Share canceled"))).toBe(true);
    expect(isShareCancel(new Error("File not found"))).toBe(false);
    expect(isShareCancel(null)).toBe(false);
  });
});
