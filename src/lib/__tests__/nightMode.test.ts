import {
  isNightModeActive,
  isWithinNightWindow,
  resolveNightWindow,
} from "@/lib/nightMode";

const at = (h: number, m = 0) => new Date(2026, 11, 11, h, m);

describe("resolveNightWindow", () => {
  it("falls back to 20:00–06:00 without a schedule", () => {
    expect(resolveNightWindow(null)).toEqual({ startMin: 20 * 60, endMin: 6 * 60 });
    expect(resolveNightWindow({ dayStartMin: 0, nightStartMin: null })).toEqual({
      startMin: 20 * 60,
      endMin: 6 * 60,
    });
  });

  it("uses the family's night start and morning day start", () => {
    expect(resolveNightWindow({ dayStartMin: 7 * 60, nightStartMin: 19 * 60 + 30 })).toEqual({
      startMin: 19 * 60 + 30,
      endMin: 7 * 60,
    });
  });

  it("ignores a day start past noon", () => {
    expect(resolveNightWindow({ dayStartMin: 14 * 60, nightStartMin: 21 * 60 })).toEqual({
      startMin: 21 * 60,
      endMin: 6 * 60,
    });
  });

  it("falls back when start and end collide", () => {
    expect(resolveNightWindow({ dayStartMin: 6 * 60, nightStartMin: 6 * 60 })).toEqual({
      startMin: 20 * 60,
      endMin: 6 * 60,
    });
  });
});

describe("isWithinNightWindow", () => {
  const wrap = { startMin: 20 * 60, endMin: 6 * 60 };

  it("handles a window that wraps midnight", () => {
    expect(isWithinNightWindow(at(19, 59), wrap)).toBe(false);
    expect(isWithinNightWindow(at(20, 0), wrap)).toBe(true);
    expect(isWithinNightWindow(at(3, 0), wrap)).toBe(true);
    expect(isWithinNightWindow(at(5, 59), wrap)).toBe(true);
    expect(isWithinNightWindow(at(6, 0), wrap)).toBe(false);
    expect(isWithinNightWindow(at(12, 0), wrap)).toBe(false);
  });

  it("handles a window that starts after midnight", () => {
    const late = { startMin: 60, endMin: 7 * 60 };
    expect(isWithinNightWindow(at(0, 30), late)).toBe(false);
    expect(isWithinNightWindow(at(1, 0), late)).toBe(true);
    expect(isWithinNightWindow(at(7, 0), late)).toBe(false);
  });
});

describe("isNightModeActive", () => {
  const window = { startMin: 20 * 60, endMin: 6 * 60 };

  it("is never active when off and always when on", () => {
    expect(isNightModeActive("off", at(3), window)).toBe(false);
    expect(isNightModeActive("on", at(12), window)).toBe(true);
  });

  it("follows the window when auto", () => {
    expect(isNightModeActive("auto", at(3), window)).toBe(true);
    expect(isNightModeActive("auto", at(12), window)).toBe(false);
  });
});
