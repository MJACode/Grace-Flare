// Public Baby Future Fund gift page API (specs/003-future-fund). Called from
// the logged-out /gift/:token page. verify_jwt = false (supabase/config.toml):
// the page token is the credential.
//
// Contract and all logic: ../_shared/giftPage.ts (vitest-tested in
// src/test/giftPage.server.test.ts). This file only wires in a service-role
// supabase-js client, Deno.env and logging.
//
// Env: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (platform-provided),
// APP_URL (existing secret, the web origin) and optional
// GIFT_PAGE_ALLOWED_ORIGINS (comma-separated extra origins, e.g. previews).

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { handleGiftPage, type GiftPageStore } from "../_shared/giftPage.ts";

const url = Deno.env.get("SUPABASE_URL") ?? "";
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
// Service role on purpose: callers are logged-out givers with no JWT, and the
// anon role has no access to gift tables, RPCs or the gift-videos bucket. The
// handler only ever reads or writes the page matching the caller's token.
const db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
const BUCKET = "gift-videos";

const allowedOrigins = [Deno.env.get("APP_URL") ?? "", ...(Deno.env.get("GIFT_PAGE_ALLOWED_ORIGINS") ?? "").split(",")]
  .map((s) => s.trim().replace(/\/$/, ""))
  .filter(Boolean);

const store: GiftPageStore = {
  async findPageByToken(token) {
    const { data, error } = await db
      .from("gift_pages")
      .select("id, child_id, parent_id, display_name, note, ways_to_give, is_active")
      .eq("token", token)
      .maybeSingle();
    if (error) throw new Error("page_lookup_failed");
    return data;
  },
  async ownerHasPlus(ownerId) {
    const { data, error } = await db.rpc("owner_has_plus", { _owner_id: ownerId });
    if (error) throw new Error("plus_lookup_failed");
    return data === true;
  },
  async findEvent(eventId, childId) {
    const { data, error } = await db
      .from("gift_events")
      .select("id, child_id, name, occasion, event_date, goal_cents, show_progress, closes_on, closed_at")
      .eq("id", eventId)
      .eq("child_id", childId)
      .maybeSingle();
    if (error) throw new Error("event_lookup_failed");
    return data;
  },
  async sumReceived(eventId) {
    // Summed here rather than with a PostgREST aggregate (off by default).
    // A page takes at most 50 gifts a day, so the row count stays small.
    const { data, error } = await db
      .from("gifts")
      .select("amount_cents")
      .eq("event_id", eventId)
      .eq("received", true)
      .not("amount_cents", "is", null)
      .limit(10000);
    if (error) throw new Error("event_sum_failed");
    return (data ?? []).reduce((s, r) => s + (r.amount_cents ?? 0), 0);
  },
  async countSubmissions(pageId, sinceIso, submitterHash) {
    let q = db.from("gifts").select("id", { count: "exact", head: true }).eq("gift_page_id", pageId).gte("created_at", sinceIso);
    if (submitterHash) q = q.eq("submitter_hash", submitterHash);
    const { count, error } = await q;
    if (error) throw new Error("count_failed");
    return count ?? 0;
  },
  async insertGift(row) {
    const { error } = await db.from("gifts").insert(row);
    return { error: error ? error.message : null };
  },
  async getGift(id) {
    const { data, error } = await db
      .from("gifts")
      .select("id, gift_page_id, video_path, video_status, created_at")
      .eq("id", id)
      .maybeSingle();
    if (error) throw new Error("gift_lookup_failed");
    return data;
  },
  async setVideo(id, status) {
    // 'none' must clear the path too (gifts_video_path_shape).
    const patch = status === "none" ? { video_status: "none", video_path: null } : { video_status: "ready" };
    const { data, error } = await db.from("gifts").update(patch).eq("id", id).select("id");
    if (error) return { error: error.message };
    return { error: data && data.length === 1 ? null : "not_updated" };
  },
  async createSignedUploadUrl(path) {
    const { data, error } = await db.storage.from(BUCKET).createSignedUploadUrl(path);
    return error || !data ? null : { token: data.token };
  },
  async statObject(path) {
    const slash = path.lastIndexOf("/");
    const { data, error } = await db.storage
      .from(BUCKET)
      .list(path.slice(0, slash), { limit: 1, search: path.slice(slash + 1) });
    const obj = !error && data ? data.find((o) => o.name === path.slice(slash + 1)) : undefined;
    if (!obj || !obj.metadata) return null;
    return { size: Number(obj.metadata.size ?? 0), mimetype: String(obj.metadata.mimetype ?? "") };
  },
  async removeObject(path) {
    await db.storage.from(BUCKET).remove([path]);
  },
};

serve((req) =>
  handleGiftPage(req, {
    store,
    hashKey: serviceKey,
    allowedOrigins,
    log: (m) => console.log(m),
  })
);
