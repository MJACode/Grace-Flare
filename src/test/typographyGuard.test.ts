import { readdirSync, readFileSync, statSync } from "fs";
import path from "path";
import { describe, expect, it } from "vitest";

// Brand minimum: visible text is never below text-xs (12px).
const MIN_PX = 12;
const SRC = path.resolve(__dirname, "..");
const SELF = path.resolve(__filename);
// PDF builders set jsPDF print sizes in pt (7–9pt body), outside the on-screen brand rule.
const EXCLUDED = new Set([
  path.join(SRC, "services/pdfReportBuilder.ts"),
  path.join(SRC, "services/preVisitPdf.ts"),
]);
const FONT_MONO_ALLOWLIST = new Set([
  "src/components/ConnectClaudeSettings.tsx",
  "src/components/onboarding/InviteShareSheet.tsx",
]);

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return name === "__tests__" ? [] : sourceFiles(full);
    return /\.(tsx?|css)$/.test(name) && full !== SELF && !EXCLUDED.has(full) ? [full] : [];
  });
}

const NUM = String.raw`\d*\.?\d+`;
const UNIT = "px|rem|em|pt";
const TEXT_ARBITRARY = new RegExp(String.raw`text-\[(?:length:)?(${NUM})(${UNIT})\]`, "gi");
const CSS_FONT_SIZE = new RegExp(String.raw`font-size\s*:\s*(${NUM})(${UNIT})`, "gi");
const FONT_SIZE_PROP = /fontSize\s*(?::|=)\s*(\{[^}\n]*\}|["'`][^"'`\n]*["'`]|[^,;})\n]*)/g;
const LITERAL = new RegExp(String.raw`(?<![\w.])(${NUM})(${UNIT})?(?![\w.])`, "gi");

function toPx(value: string, unit = "px"): number {
  const n = parseFloat(value);
  switch (unit.toLowerCase()) {
    case "rem":
    case "em":
      return n * 16;
    case "pt":
      return (n * 4) / 3;
    default:
      return n;
  }
}

export function findViolations(relPath: string, source: string): string[] {
  const out: string[] = [];
  source.split("\n").forEach((line, i) => {
    const at = `${relPath}:${i + 1}`;
    for (const m of line.matchAll(TEXT_ARBITRARY)) {
      if (toPx(m[1], m[2]) < MIN_PX) out.push(`${at} ${m[0]}`);
    }
    for (const m of line.matchAll(CSS_FONT_SIZE)) {
      if (toPx(m[1], m[2]) < MIN_PX) out.push(`${at} ${m[0]}`);
    }
    // Best-effort: any numeric literal in the fontSize expression (covers ternaries).
    for (const m of line.matchAll(FONT_SIZE_PROP)) {
      const small = [...m[1].matchAll(LITERAL)].some((n) => toPx(n[1], n[2]) < MIN_PX);
      if (small) out.push(`${at} ${m[0].trim()}`);
    }
    if (/\bfont-mono\b/.test(line) && !FONT_MONO_ALLOWLIST.has(relPath)) {
      out.push(`${at} font-mono`);
    }
  });
  return out;
}

describe("typography guard", () => {
  it("keeps every text size in src at or above 12px, and font-mono to its allowlist", () => {
    const violations = sourceFiles(SRC).flatMap((file) => {
      const rel = path.relative(path.resolve(SRC, ".."), file).split(path.sep).join("/");
      return findViolations(rel, readFileSync(file, "utf8"));
    });
    expect(violations).toEqual([]);
  });

  it("flags each rule it enforces", () => {
    expect(findViolations("src/x.tsx", '<p className="text-[10px]">')).toHaveLength(1);
    expect(findViolations("src/x.tsx", '<p className="text-[0.6875rem]">')).toHaveLength(1);
    expect(findViolations("src/x.tsx", "tick={{ fontSize: 11 }}")).toHaveLength(1);
    expect(findViolations("src/x.tsx", "<Text fontSize={9} />")).toHaveLength(1);
    expect(findViolations("src/x.css", "  font-size: 10px;")).toHaveLength(1);
    expect(findViolations("src/x.tsx", 'style={{ fontSize: "10px" }}')).toHaveLength(1);
    expect(findViolations("src/x.tsx", "style={{ fontSize: '0.6rem' }}")).toHaveLength(1);
    expect(findViolations("src/x.tsx", '<text fontSize="10">')).toHaveLength(1);
    expect(findViolations("src/x.tsx", '<Text fontSize={"10"} />')).toHaveLength(1);
    expect(findViolations("src/x.tsx", "tick={{ fontSize: isMobile ? 10 : 12 }}")).toHaveLength(1);
    expect(findViolations("src/x.tsx", '<p className="text-[.625rem]">')).toHaveLength(1);
    expect(findViolations("src/x.tsx", '<p className="text-[0.7em]">')).toHaveLength(1);
    expect(findViolations("src/x.tsx", '<p className="text-[8pt]">')).toHaveLength(1);
    expect(findViolations("src/x.tsx", '<p className="text-[length:10px]">')).toHaveLength(1);
    expect(findViolations("src/x.tsx", '<p className="text-[10PX]">')).toHaveLength(1);
    expect(findViolations("src/x.css", "  font-size: 0.6em;")).toHaveLength(1);
    expect(findViolations("src/x.css", "  font-size: 10PX;")).toHaveLength(1);
    expect(findViolations("src/x.tsx", '<code className="font-mono">')).toHaveLength(1);
    expect(
      findViolations(
        "src/x.tsx",
        '<p className="text-[12px] text-[0.8rem] text-[length:9pt]" /> fontSize: 12 fontSize={14} font-size: 0.75rem',
      ),
    ).toEqual([]);
    expect(findViolations("src/x.tsx", 'tick={{ fontSize: isMobile ? 12 : 14 }} fontSize="0.75rem"')).toEqual([]);
    expect(findViolations("src/x.tsx", '<text fontSize="12">Day 5 of 7</text>')).toEqual([]);
    expect(
      findViolations("src/components/ConnectClaudeSettings.tsx", '<p className="font-mono">'),
    ).toEqual([]);
  });
});
