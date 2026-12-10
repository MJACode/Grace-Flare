import { describe, it, expect } from "vitest";
import {
  MCP_SERVER_URL,
  SETUP_GUIDES,
  assistantDisplayName,
  buildSetupGuides,
} from "@/lib/aiAssistantGuides";

describe("assistantDisplayName", () => {
  it("maps known registered client names", () => {
    expect(assistantDisplayName("Claude")).toBe("Claude");
    expect(assistantDisplayName("claude.ai connector")).toBe("Claude");
    expect(assistantDisplayName("ChatGPT")).toBe("ChatGPT");
    expect(assistantDisplayName("OpenAI Apps")).toBe("ChatGPT");
    expect(assistantDisplayName("Grok")).toBe("Grok");
    expect(assistantDisplayName("xAI")).toBe("Grok");
    expect(assistantDisplayName("x.ai connector")).toBe("Grok");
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
    }
  });

  it("uses the full URL it is given", () => {
    const url = "https://graceflare.com/mcp";
    for (const guide of buildSetupGuides(url)) {
      expect(guide.steps.some((s) => s.includes(url))).toBe(true);
    }
  });
});
