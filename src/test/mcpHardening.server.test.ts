import { describe, expect, it, vi } from "vitest";
import {
  buildRpcCall,
  CHILD_DATA_TOOLS,
  dispatchChildDataTool,
  TOOL_ERRORS,
} from "../../supabase/functions/_shared/childDataTools";
import {
  DEFAULT_CLIENT_NAME,
  isAllowedRedirectUri,
  isValidCodeVerifier,
  isValidS256Challenge,
  isWithinRefreshReuseGrace,
  MCP_SCOPE,
  REFRESH_REUSE_GRACE_MS,
  normalizeScope,
  sanitizeClientName,
  routeSuffix,
  validateRegistration,
} from "../../supabase/functions/_shared/mcpOAuth";
import { isRecognizedAssistantHost, redirectHostInfo } from "@/lib/mcpKnownHosts";

const CHILD = "1b4e28ba-2fa1-41d2-883f-0016d3cca427";

// Fake user-scoped Supabase client: records rpc calls, answers the gate.
function fakeClient(opts: {
  allowed?: boolean;
  gateError?: boolean;
  data?: unknown;
  rpcError?: string;
}) {
  const calls: Array<{ fn: string; args: Record<string, unknown> }> = [];
  const client = {
    rpc: vi.fn(async (fn: string, args: Record<string, unknown>) => {
      calls.push({ fn, args });
      if (fn === "mcp_can_read_child") {
        return opts.gateError
          ? { data: null, error: { message: "permission denied for function mcp_can_read_child" } }
          : { data: opts.allowed ?? false, error: null };
      }
      if (opts.rpcError) return { data: null, error: { message: opts.rpcError } };
      return { data: "data" in opts ? opts.data : [], error: null };
    }),
  };
  return { client, calls };
}

describe("childDataTools input validation", () => {
  it("rejects a non-UUID child_id before any RPC", async () => {
    const { client, calls } = fakeClient({ allowed: true });
    for (const bad of ["", "abc", "1; drop table children", 42, null]) {
      const r = await dispatchChildDataTool(client, "get_recent_sleep", { child_id: bad });
      expect(r).toMatchObject({ ok: false, is_error: true, content: TOOL_ERRORS.invalidArguments });
    }
    expect(calls).toHaveLength(0);
  });

  it("clamps hours to 1-720 and days to 1-90, integers only", () => {
    expect(buildRpcCall("get_recent_feeds", { child_id: CHILD, hours: 99999 })?.rpcArgs._hours).toBe(720);
    expect(buildRpcCall("get_recent_feeds", { child_id: CHILD, hours: -5 })?.rpcArgs._hours).toBe(1);
    expect(buildRpcCall("get_summary", { child_id: CHILD, days: 365 })?.rpcArgs._days).toBe(90);
    expect(buildRpcCall("get_summary", { child_id: CHILD, days: 0 })?.rpcArgs._days).toBe(1);
    expect(buildRpcCall("get_recent_feeds", { child_id: CHILD, hours: 1.5 })).toBeNull();
    expect(buildRpcCall("get_recent_feeds", { child_id: CHILD, hours: "48" })).toBeNull();
    expect(buildRpcCall("get_recent_feeds", { child_id: CHILD })?.rpcArgs).toEqual({ _child_id: CHILD });
  });

  it("checks enums and booleans", () => {
    expect(buildRpcCall("get_milestones", { child_id: CHILD, status: "achieved" })?.rpcArgs._status).toBe("achieved");
    expect(buildRpcCall("get_milestones", { child_id: CHILD, status: "all" })).toBeNull();
    expect(buildRpcCall("get_illnesses", { child_id: CHILD, active_only: "true" })).toBeNull();
    expect(buildRpcCall("get_vaccinations", { child_id: CHILD, upcoming_only: true })?.rpcArgs._upcoming_only).toBe(true);
  });

  it("rejects non-object arguments", async () => {
    const { client } = fakeClient({ allowed: true });
    const r = await dispatchChildDataTool(client, "get_growth", ["x"]);
    expect(r.content).toBe(TOOL_ERRORS.invalidArguments);
  });
});

describe("childDataTools co-parent gate", () => {
  it("returns the same not-found result when the gate denies (caregiver, viewer, foreign id)", async () => {
    const { client, calls } = fakeClient({ allowed: false });
    const r = await dispatchChildDataTool(client, "get_recent_diapers", { child_id: CHILD });
    expect(r).toEqual({ ok: false, is_error: true, content: TOOL_ERRORS.notFound });
    expect(calls.map((c) => c.fn)).toEqual(["mcp_can_read_child"]);
  });

  it("calls the gate, then the RPC, when allowed", async () => {
    const { client, calls } = fakeClient({ allowed: true, data: [{ diaper_type: "wet" }] });
    const r = await dispatchChildDataTool(client, "get_recent_diapers", { child_id: CHILD, hours: 24 });
    expect(r).toEqual({ ok: true, content: JSON.stringify([{ diaper_type: "wet" }]) });
    expect(calls).toEqual([
      { fn: "mcp_can_read_child", args: { _child_id: CHILD } },
      { fn: "get_recent_diapers", args: { _child_id: CHILD, _hours: 24 } },
    ]);
  });

  it("list_accessible_children skips the per-child gate (filtered in SQL)", async () => {
    const { client, calls } = fakeClient({ data: [] });
    await dispatchChildDataTool(client, "list_accessible_children", {});
    expect(calls.map((c) => c.fn)).toEqual(["list_accessible_children"]);
  });

  it("treats a null profile as not found", async () => {
    const { client } = fakeClient({ allowed: true, data: null });
    const r = await dispatchChildDataTool(client, "get_child_profile", { child_id: CHILD });
    expect(r.content).toBe(TOOL_ERRORS.notFound);
  });
});

describe("childDataTools error discipline", () => {
  it("never returns Postgres messages or the unknown tool name", async () => {
    const { client } = fakeClient({ allowed: true, rpcError: 'relation "public.sleep_logs" does not exist' });
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await dispatchChildDataTool(client, "get_recent_sleep", { child_id: CHILD });
    expect(r.content).toBe(TOOL_ERRORS.failed);

    const gate = fakeClient({ gateError: true });
    const g = await dispatchChildDataTool(gate.client, "get_growth", { child_id: CHILD });
    expect(g.content).toBe(TOOL_ERRORS.failed);

    const u = await dispatchChildDataTool(client, "drop_everything<script>", {});
    expect(u.content).toBe(TOOL_ERRORS.unknownTool);
    const proto = await dispatchChildDataTool(client, "__proto__", {});
    expect(proto.content).toBe(TOOL_ERRORS.unknownTool);
    errSpy.mockRestore();
  });

  it("tool descriptions don't mention internal columns", () => {
    for (const t of CHILD_DATA_TOOLS) {
      expect(t.description).not.toMatch(/parent_id|user_id|created_at|updated_at/);
    }
  });
});

describe("mcpOAuth validators", () => {
  it("accepts RFC 7636 verifiers and S256 challenges only", () => {
    expect(isValidCodeVerifier("a".repeat(43))).toBe(true);
    expect(isValidCodeVerifier("A-._~".padEnd(128, "z"))).toBe(true);
    expect(isValidCodeVerifier("a".repeat(42))).toBe(false);
    expect(isValidCodeVerifier("a".repeat(129))).toBe(false);
    expect(isValidCodeVerifier("a".repeat(42) + "+")).toBe(false);
    expect(isValidS256Challenge("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM")).toBe(true);
    expect(isValidS256Challenge("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM=")).toBe(false);
    expect(isValidS256Challenge("plain")).toBe(false);
    expect(isValidS256Challenge(undefined)).toBe(false);
  });

  it("allows only the child:read scope", () => {
    expect(normalizeScope(null)).toBe(MCP_SCOPE);
    expect(normalizeScope("  ")).toBe(MCP_SCOPE);
    expect(normalizeScope("child:read")).toBe(MCP_SCOPE);
    expect(normalizeScope("child:read child:write")).toBeNull();
    expect(normalizeScope("admin")).toBeNull();
    expect(normalizeScope(5)).toBeNull();
  });

  it("sanitises client_name to 64 chars without control characters", () => {
    expect(sanitizeClientName("  Claude  ")).toBe("Claude");
    expect(sanitizeClientName("x".repeat(200))).toHaveLength(64);
    expect(sanitizeClientName("Evil\u0000\nApp")).toBe("EvilApp");
    expect(sanitizeClientName("")).toBe(DEFAULT_CLIENT_NAME);
    expect(sanitizeClientName(null)).toBe(DEFAULT_CLIENT_NAME);
  });

  it("validates redirect URIs", () => {
    expect(isAllowedRedirectUri("https://claude.ai/api/mcp/auth_callback")).toBe(true);
    expect(isAllowedRedirectUri("http://localhost:6274/callback")).toBe(true);
    expect(isAllowedRedirectUri("http://evil.com/cb")).toBe(false);
    expect(isAllowedRedirectUri("https://claude.ai/cb#frag")).toBe(false);
    expect(isAllowedRedirectUri("https://user:pw@claude.ai/cb")).toBe(false);
    expect(isAllowedRedirectUri("https://claude.ai/" + "a".repeat(512))).toBe(false);
    expect(isAllowedRedirectUri("javascript:alert(1)")).toBe(false);
  });

  it("caps registration at 5 redirect URIs", () => {
    const ok = validateRegistration({ redirect_uris: ["https://a.example/cb"], client_name: "A" });
    expect(ok).toEqual({ ok: true, redirectUris: ["https://a.example/cb"], clientName: "A" });
    const many = validateRegistration({
      redirect_uris: Array.from({ length: 6 }, (_, i) => `https://a.example/${i}`),
    });
    expect(many.ok).toBe(false);
    expect(validateRegistration({ redirect_uris: [] }).ok).toBe(false);
    expect(validateRegistration([]).ok).toBe(false);
    const bad = validateRegistration({ redirect_uris: ["https://a.example/cb#x"] });
    expect(bad.ok).toBe(false);
    expect(bad.ok === false && bad.description.includes("a.example")).toBe(false);
  });
});

describe("refresh-token reuse grace window", () => {
  const rotated = "2026-12-10T12:00:00.000Z";
  const t0 = Date.parse(rotated);

  it("treats a re-presented token within 30s of rotation as a retry (no revoke)", () => {
    expect(REFRESH_REUSE_GRACE_MS).toBe(30_000);
    expect(isWithinRefreshReuseGrace(rotated, t0)).toBe(true);
    expect(isWithinRefreshReuseGrace(rotated, t0 + 29_999)).toBe(true);
    expect(isWithinRefreshReuseGrace(rotated, t0 + 30_000)).toBe(true);
  });

  it("treats anything later, or with no rotation time, as reuse (revoke)", () => {
    expect(isWithinRefreshReuseGrace(rotated, t0 + 30_001)).toBe(false);
    expect(isWithinRefreshReuseGrace(rotated, t0 + 86_400_000)).toBe(false);
    expect(isWithinRefreshReuseGrace(null, t0)).toBe(false);
    expect(isWithinRefreshReuseGrace(undefined, t0)).toBe(false);
    expect(isWithinRefreshReuseGrace("not a date", t0)).toBe(false);
    // a rotation time in the future (clock skew) is not a grace match
    expect(isWithinRefreshReuseGrace(rotated, t0 - 1)).toBe(false);
  });
});

describe("mcpKnownHosts", () => {
  it("recognises the major assistants, their subdomains and localhost", () => {
    for (const h of ["claude.ai", "www.claude.ai", "claude.com", "chatgpt.com", "auth.openai.com", "grok.com", "x.ai", "api.x.ai", "localhost", "127.0.0.1", "CLAUDE.AI."]) {
      expect(isRecognizedAssistantHost(h)).toBe(true);
    }
  });

  it("does not recognise lookalikes", () => {
    for (const h of ["evilclaude.ai", "claude.ai.evil.com", "chatgpt.co", "notx.ai", "", "example.com"]) {
      expect(isRecognizedAssistantHost(h)).toBe(false);
    }
  });

  it("reads the host from the redirect_uri itself", () => {
    expect(redirectHostInfo("https://claude.ai/api/mcp/auth_callback")).toEqual({ host: "claude.ai", recognized: true });
    expect(redirectHostInfo("http://localhost:6274/cb")).toEqual({ host: "localhost:6274", recognized: true });
    expect(redirectHostInfo("https://claude.ai.evil.com/cb")).toEqual({ host: "claude.ai.evil.com", recognized: false });
    expect(redirectHostInfo("not a url")).toBeNull();
    expect(redirectHostInfo(null)).toBeNull();
  });
});

describe("routeSuffix", () => {
  it("strips the hosted function-name prefix (/mcp/...)", () => {
    expect(routeSuffix("/mcp/oauth/register")).toBe("/oauth/register");
    expect(routeSuffix("/mcp/.well-known/oauth-authorization-server")).toBe(
      "/.well-known/oauth-authorization-server",
    );
    expect(routeSuffix("/mcp/.well-known/oauth-protected-resource/mcp")).toBe(
      "/.well-known/oauth-protected-resource/mcp",
    );
  });

  it("resolves the Vercel /mcp rewrite (/mcp/mcp) to the MCP endpoint", () => {
    expect(routeSuffix("/mcp/mcp")).toBe("/mcp");
    expect(routeSuffix("/mcp/mcp/")).toBe("/mcp");
  });

  it("still strips the full /functions/v1/mcp prefix", () => {
    expect(routeSuffix("/functions/v1/mcp/oauth/token")).toBe("/oauth/token");
    expect(routeSuffix("/functions/v1/mcp/mcp")).toBe("/mcp");
  });

  it("does not strip a prefix that only looks like the function name", () => {
    expect(routeSuffix("/mcpx/oauth/token")).toBe("/mcpx/oauth/token");
    expect(routeSuffix("/mcp")).toBe("/");
  });
});
