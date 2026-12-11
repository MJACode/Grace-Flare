import { act, render } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ThemeProvider, useTheme } from "@/hooks/useTheme";
import type { NightModePreference } from "@/lib/nightMode";

const children = vi.hoisted(() => ({
  list: [] as { id: string; day_start_time: string | null; night_start_time: string | null }[],
}));

vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));

const root = document.documentElement;
let setNightMode: (mode: NightModePreference) => void = () => {};
let nightActive = false;

function Capture() {
  const ctx = useTheme();
  setNightMode = ctx.setNightMode;
  nightActive = ctx.nightActive;
  return null;
}

function renderProvider(prefs: Record<string, unknown>) {
  localStorage.setItem("prefs_u1", JSON.stringify(prefs));
  const queryClient = new QueryClient();
  if (children.list.length) queryClient.setQueryData(["children"], children.list);
  return render(
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <Capture />
      </ThemeProvider>
    </QueryClientProvider>,
  );
}

beforeAll(() => {
  window.matchMedia = vi.fn().mockReturnValue({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }) as unknown as typeof window.matchMedia;
});

beforeEach(() => {
  localStorage.clear();
  children.list = [];
  root.className = "";
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("ThemeProvider night mode", () => {
  it("defaults to off and leaves a light theme alone", () => {
    vi.setSystemTime(new Date(2026, 11, 11, 3, 0));
    renderProvider({ theme: "light" });
    expect(root.classList.contains("night")).toBe(false);
    expect(root.classList.contains("dark")).toBe(false);
  });

  it("adds dark and night when always on, and removes both when switched off", () => {
    vi.setSystemTime(new Date(2026, 11, 11, 12, 0));
    renderProvider({ theme: "light", nightMode: "on" });
    expect(root.classList.contains("night")).toBe(true);
    expect(root.classList.contains("dark")).toBe(true);
    expect(nightActive).toBe(true);

    act(() => setNightMode("off"));
    expect(nightActive).toBe(false);
    expect(root.classList.contains("night")).toBe(false);
    expect(root.classList.contains("dark")).toBe(false);
  });

  it("keeps dark when the theme is dark and night mode ends", () => {
    vi.setSystemTime(new Date(2026, 11, 11, 12, 0));
    renderProvider({ theme: "dark", nightMode: "on" });
    act(() => setNightMode("off"));
    expect(root.classList.contains("night")).toBe(false);
    expect(root.classList.contains("dark")).toBe(true);
  });

  it("turns on at the family's night start when auto", () => {
    children.list = [{ id: "c1", day_start_time: "07:00", night_start_time: "19:30" }];
    vi.setSystemTime(new Date(2026, 11, 11, 19, 29, 0));
    renderProvider({ theme: "light", nightMode: "auto" });
    expect(root.classList.contains("night")).toBe(false);

    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(root.classList.contains("night")).toBe(true);
    expect(root.classList.contains("dark")).toBe(true);
  });

  it("falls back to 20:00 when the children cache is cold", () => {
    vi.setSystemTime(new Date(2026, 11, 11, 19, 59, 0));
    renderProvider({ theme: "light", nightMode: "auto" });
    expect(root.classList.contains("night")).toBe(false);

    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(root.classList.contains("night")).toBe(true);
  });

  it("re-evaluates when the app becomes visible again", () => {
    vi.setSystemTime(new Date(2026, 11, 11, 12, 0));
    renderProvider({ theme: "light", nightMode: "auto" });
    expect(root.classList.contains("night")).toBe(false);

    vi.setSystemTime(new Date(2026, 11, 12, 3, 0));
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(root.classList.contains("night")).toBe(true);
  });

  it("drops an unknown stored value to off", () => {
    vi.setSystemTime(new Date(2026, 11, 11, 3, 0));
    renderProvider({ theme: "light", nightMode: "bright" });
    expect(root.classList.contains("night")).toBe(false);
  });
});
