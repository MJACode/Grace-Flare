import { APP_URL } from "@/lib/appUrl";

export const MCP_SERVER_URL = `${APP_URL}/mcp`;

export type AssistantId = "claude" | "chatgpt" | "grok";

export interface SetupGuide {
  id: AssistantId;
  name: string;
  steps: string[];
  note: string;
}

/** Last step of every guide. Vendor-neutral so menu renames don't make it wrong. */
export const TRAINING_STEP =
  "Optional: in your assistant's settings, turn off any option that lets it use your chats to improve its models.";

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
        TRAINING_STEP,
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
        TRAINING_STEP,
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
        TRAINING_STEP,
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

/**
 * The name the app registered itself under, as-is. Registration is open, so
 * any app can claim any name: we never upgrade it to a brand ("Not Claude"
 * must not read as "Claude"). Resolving the brand from the verified redirect
 * host is a follow-up (needs an RPC change).
 */
export function assistantDisplayName(clientName: string | null | undefined): string {
  const registered = (clientName ?? "").trim();
  return registered.length > 0 ? registered.slice(0, 40) : "An app";
}
