const h = vi.hoisted(() => ({
  profile: {
    vpc_completed_at: null as string | null,
    vpc_first_confirmation_at: "2026-12-01T00:00:00Z" as string | null,
    vpc_second_token_expires_at: null as string | null,
  },
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: h.profile, error: null }) }) }) }),
    auth: { getSession: async () => ({ data: { session: { access_token: "tok" } } }) },
  },
}));

import { checkAndRequestVpc } from "@/lib/vpcGate";

function respondWith(status: number, body: unknown) {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(body), { status })));
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("checkAndRequestVpc error copy", () => {
  it("shows the parent-facing message, not the machine code, for consent_required", async () => {
    const message = "Accept the Terms and Privacy Policy first, then try adding your child again.";
    respondWith(409, { error: "consent_required", message });

    await expect(checkAndRequestVpc("u-1")).resolves.toEqual({ kind: "error", message });
  });

  it("falls back to body.error when there is no message", async () => {
    respondWith(429, { error: "Too many requests. Try again in a few minutes." });

    await expect(checkAndRequestVpc("u-1")).resolves.toEqual({
      kind: "error",
      message: "Too many requests. Try again in a few minutes.",
    });
  });

  it("falls back to the HTTP status when the body has neither", async () => {
    respondWith(500, {});

    await expect(checkAndRequestVpc("u-1")).resolves.toEqual({ kind: "error", message: "HTTP 500" });
  });

  it("still reports a sent second email on success", async () => {
    respondWith(200, { ok: true, expires_at: "2026-12-12T00:00:00Z" });

    await expect(checkAndRequestVpc("u-1")).resolves.toEqual({
      kind: "second_email_sent",
      expiresAt: "2026-12-12T00:00:00Z",
    });
  });
});
