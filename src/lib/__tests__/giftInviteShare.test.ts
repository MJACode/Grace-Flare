import { InviteShareError, shareInvite } from "@/lib/giftInviteShare";

const cap = vi.hoisted(() => ({
  native: false,
  share: vi.fn(),
  writeFile: vi.fn(),
  deleteFile: vi.fn(),
  clipboard: vi.fn(),
}));

vi.mock("@capacitor/core", () => ({ Capacitor: { isNativePlatform: () => cap.native } }));
vi.mock("@capacitor/share", () => ({ Share: { share: cap.share } }));
vi.mock("@capacitor/clipboard", () => ({ Clipboard: { write: cap.clipboard } }));
vi.mock("@capacitor/filesystem", () => ({
  Directory: { Cache: "CACHE" },
  Filesystem: { writeFile: cap.writeFile, deleteFile: cap.deleteFile },
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

const card = new Blob([new Uint8Array([1, 2, 3])], { type: "image/jpeg" });
const base = { title: "A gift for Ava", text: "Hi!\n\nhttps://x/gift/t?for=birthday" };
const writeText = vi.fn();

beforeEach(() => {
  cap.native = false;
  Object.values(cap).forEach((f) => typeof f === "function" && f.mockReset());
  cap.deleteFile.mockResolvedValue(undefined);
  writeText.mockReset().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  Object.defineProperty(navigator, "share", { configurable: true, value: undefined });
  Object.defineProperty(navigator, "canShare", { configurable: true, value: undefined });
  URL.createObjectURL = vi.fn(() => "blob:x");
  URL.revokeObjectURL = vi.fn();
});

describe("iOS app", () => {
  beforeEach(() => {
    cap.native = true;
    cap.writeFile.mockResolvedValue({ uri: "file:///cache/grace-flare-invite.jpg" });
  });

  it("shares the card file and text, copies the text too, then deletes the cache file", async () => {
    cap.share.mockResolvedValue({});
    cap.clipboard.mockResolvedValue(undefined);
    await expect(shareInvite({ ...base, card })).resolves.toBe("sharedTextCopied");
    expect(cap.clipboard).toHaveBeenCalledWith({ string: base.text });
    expect(cap.share).toHaveBeenCalledWith(
      expect.objectContaining({ text: base.text, files: ["file:///cache/grace-flare-invite.jpg"] }),
    );
    expect(cap.deleteFile).toHaveBeenCalledWith({ path: "grace-flare-invite.jpg", directory: "CACHE" });
  });

  it("treats a cancelled sheet as dismissed and still deletes the file", async () => {
    cap.share.mockRejectedValue(new Error("Share canceled"));
    await expect(shareInvite({ ...base, card })).resolves.toBe("dismissed");
    expect(cap.deleteFile).toHaveBeenCalled();
  });

  it("reports a card that can't be saved", async () => {
    cap.writeFile.mockRejectedValue(new Error("disk full"));
    const err = await shareInvite({ ...base, card }).catch((e) => e);
    expect(err).toBeInstanceOf(InviteShareError);
    expect(err.reason).toBe("card_save");
    expect(cap.share).not.toHaveBeenCalled();
  });

  it("reports a share sheet failure that isn't a cancel", async () => {
    cap.share.mockRejectedValue(new Error("No activity"));
    const err = await shareInvite({ ...base, card }).catch((e) => e);
    expect(err.reason).toBe("share");
  });

  it("shares text only without a card", async () => {
    cap.share.mockResolvedValue({});
    await shareInvite({ ...base });
    expect(cap.writeFile).not.toHaveBeenCalled();
    expect(cap.share.mock.calls[0][0].files).toBeUndefined();
  });
});

describe("web", () => {
  it("uses Web Share with the card when the browser can attach files", async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "share", { configurable: true, value: share });
    Object.defineProperty(navigator, "canShare", { configurable: true, value: () => true });
    await expect(shareInvite({ ...base, card })).resolves.toBe("shared");
    expect(share.mock.calls[0][0].files).toHaveLength(1);
    expect(writeText).not.toHaveBeenCalled();
  });

  it("copies the text and downloads the card when files can't be shared", async () => {
    const share = vi.fn();
    Object.defineProperty(navigator, "share", { configurable: true, value: share });
    Object.defineProperty(navigator, "canShare", { configurable: true, value: () => false });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    await expect(shareInvite({ ...base, card })).resolves.toBe("copied");
    expect(share).not.toHaveBeenCalled();
    expect(writeText).toHaveBeenCalledWith(base.text);
    expect(click).toHaveBeenCalled();
    click.mockRestore();
  });

  it("returns dismissed when the giver closes Web Share", async () => {
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: vi.fn().mockRejectedValue(new DOMException("x", "AbortError")),
    });
    await expect(shareInvite(base)).resolves.toBe("dismissed");
  });

  it("reports unavailable, without an automatic copy, when Web Share fails", async () => {
    Object.defineProperty(navigator, "share", { configurable: true, value: vi.fn().mockRejectedValue(new Error("nope")) });
    Object.defineProperty(navigator, "canShare", { configurable: true, value: () => true });
    await expect(shareInvite(base)).resolves.toBe("unavailable");
    await expect(shareInvite({ ...base, card })).resolves.toBe("unavailable");
    expect(writeText).not.toHaveBeenCalled();
  });

  it("copies straight away when there's no Web Share", async () => {
    await expect(shareInvite(base)).resolves.toBe("copied");
    expect(writeText).toHaveBeenCalledWith(base.text);
  });

  it("explains a failed copy", async () => {
    writeText.mockRejectedValue(new Error("denied"));
    const err = await shareInvite(base).catch((e) => e);
    expect(err.reason).toBe("copy");
  });
});
