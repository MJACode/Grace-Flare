import { APP_URL } from "@/lib/appUrl";

export const MCP_SERVER_URL = `${APP_URL}/mcp`;

export type AssistantId = "claude" | "chatgpt" | "grok";

export interface SetupGuide {
  id: AssistantId;
  name: string;
  steps: string[];
  note: string;
}

export function buildSetupGuides(serverUrl: string): SetupGuide[] {
  return [
    {
      id: "claude",
      name: "Claude",
      steps: [
        "In the Claude app or on claude.ai, open Settings, then Connectors.",
        `Tap Add custom connector and paste ${serverUrl}.`,
        "Tap Connect, sign in with your Grace Flare email and tap Approve access.",
        "Start a new chat and ask about your baby's sleep, feeds or milestones.",
      ],
      note: "Free Claude plans allow one custom connector.",
    },
    {
      id: "chatgpt",
      name: "ChatGPT",
      steps: [
        "On chatgpt.com, open Settings, then Apps.",
        "Under Advanced settings, turn on Developer mode if ChatGPT asks for it.",
        `Choose Create app, paste ${serverUrl} and pick OAuth.`,
        "Sign in with your Grace Flare email, tap Approve access, then pick Grace Flare in a new chat.",
      ],
      note: "Set it up on the web. Menu names differ between ChatGPT plans.",
    },
    {
      id: "grok",
      name: "Grok",
      steps: [
        "Go to grok.com/connectors.",
        "Tap New Connector, then Custom.",
        `Paste ${serverUrl}, sign in with your Grace Flare email and tap Approve access.`,
        "Ask Grok about your baby's sleep in a new chat.",
      ],
      note: "Set it up on grok.com.",
    },
  ];
}

export const SETUP_GUIDES = buildSetupGuides(MCP_SERVER_URL);

export const TRY_ASKING: string[] = [
  "What's our nap pattern this week?",
  "How much did the baby eat yesterday?",
  "What milestones has she hit so far?",
];

const KNOWN_ASSISTANTS: [RegExp, string][] = [
  [/claude/i, "Claude"],
  [/chatgpt|openai/i, "ChatGPT"],
  [/grok|\bx\.?ai\b/i, "Grok"],
];

export function assistantDisplayName(clientName: string | null | undefined): string {
  const registered = (clientName ?? "").trim();
  for (const [pattern, name] of KNOWN_ASSISTANTS) {
    if (pattern.test(registered)) return name;
  }
  return registered.length > 0 ? registered.slice(0, 40) : "An app";
}
