import { describe, it, expect } from "vitest";
import {
  MCP_SERVER_URL,
  SETUP_GUIDES,
  TRAINING_STEP,
  assistantDisplayName,
  buildSetupGuides,
} from "@/lib/aiAssistantGuides";

describe("assistantDisplayName", () => {
  it("shows the registered name as-is, never upgrading it to a brand", () => {
    expect(assistantDisplayName("Claude")).toBe("Claude");
    expect(assistantDisplayName("Not Claude – data export")).toBe("Not Claude – data export");
    expect(assistantDisplayName("OpenAI Apps")).toBe("OpenAI Apps");
  });

  it("keeps unknown names, truncated to 40 characters", () => {
    expect(assistantDisplayName("  My Tool  ")).toBe("My Tool");
    expect(assistantDisplayName("a".repeat(60))).toBe("a".repeat(40));
    expect(assistantDisplayName("Taxaid")).toBe("Taxaid");
  });

  it("falls back for a missing name", () => {
    expect(assistantDisplayName(null)).toBe("An app");
    expect(assistantDisplayName(undefined)).toBe("An app");
    expect(assistantDisplayName("   ")).toBe("An app");
  });
});

describe("SETUP_GUIDES", () => {
  it("covers Claude, ChatGPT and Grok in that order", () => {
    expect(SETUP_GUIDES.map((g) => g.id)).toEqual(["claude", "chatgpt", "grok"]);
  });

  it("puts the server URL in a step of every guide", () => {
    expect(MCP_SERVER_URL.endsWith("/mcp")).toBe(true);
    for (const guide of SETUP_GUIDES) {
      expect(guide.steps.some((s) => s.includes(MCP_SERVER_URL))).toBe(true);
      expect(guide.note.length).toBeGreaterThan(0);
      expect(guide.steps[guide.steps.length - 1]).toBe(TRAINING_STEP);
    }
  });

  it("uses the full URL it is given", () => {
    const url = "https://graceflare.com/mcp";
    for (const guide of buildSetupGuides(url)) {
      expect(guide.steps.some((s) => s.includes(url))).toBe(true);
    }
  });
});
