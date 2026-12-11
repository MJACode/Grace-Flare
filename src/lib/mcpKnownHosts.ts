// Redirect hosts the MCP consent page treats as recognised AI assistants.
//
// This is a display hint only: it decides whether McpConsentPage shows the
// "We don't recognise this app" warning. It is NOT a registration allowlist —
// any https redirect URI can still register, so untested clients keep working.
// The host is always read from the same redirect_uri the page posts to
// /oauth/approve (which re-validates it), so what the parent sees is where
// the authorization code goes.

const KNOWN_ASSISTANT_DOMAINS = [
  "claude.ai",
  "claude.com",
  "chatgpt.com",
  "openai.com",
  "grok.com",
  "x.ai",
];

const LOCAL_HOSTS = ["localhost", "127.0.0.1"];

export function isRecognizedAssistantHost(hostname: string): boolean {
  const h = hostname.trim().toLowerCase().replace(/\.$/, "");
  if (!h) return false;
  if (LOCAL_HOSTS.includes(h)) return true;
  return KNOWN_ASSISTANT_DOMAINS.some((d) => h === d || h.endsWith(`.${d}`));
}

// host (with port) for display + hostname for the recognition check, or null
// when the URI can't be parsed.
export function redirectHostInfo(
  redirectUri: string | null,
): { host: string; recognized: boolean } | null {
  if (!redirectUri) return null;
  try {
    const u = new URL(redirectUri);
    if (!u.host) return null;
    return { host: u.host, recognized: isRecognizedAssistantHost(u.hostname) };
  } catch {
    return null;
  }
}
