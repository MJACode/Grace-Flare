import { Capacitor } from "@capacitor/core";
import { Directory, Filesystem } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import { supabase } from "@/integrations/supabase/client";

// Gift videos live in the private gift-videos bucket at
// {owner_id}/{child_id}/{gift_id}.{ext}. storage.protect_delete blocks SQL
// deletes, so every app-side delete goes through the Storage API *before* the
// row goes (tasks.md PR 2 gate; legal-review-log 2026-12-09 follow-up 6).
export const GIFT_VIDEO_BUCKET = "gift-videos";

const SIGNED_URL_SECONDS = 5 * 60;
const LIST_PAGE = 1000;

export class GiftVideoError extends Error {}

/** Removes every video under one child's folder. Throws if any removal fails. */
export async function removeChildGiftVideos(ownerId: string, childId: string): Promise<void> {
  const folder = `${ownerId}/${childId}`;
  const bucket = supabase.storage.from(GIFT_VIDEO_BUCKET);
  // Removing shifts the listing, so always read the first page until empty.
  for (let guard = 0; guard < 100; guard += 1) {
    const { data, error } = await bucket.list(folder, { limit: LIST_PAGE });
    if (error) throw new GiftVideoError(error.message);
    const paths = (data ?? []).filter((o) => o.id).map((o) => `${folder}/${o.name}`);
    if (paths.length === 0) return;
    const { data: removed, error: rmError } = await bucket.remove(paths);
    if (rmError) throw new GiftVideoError(rmError.message);
    // A remove the policy silently skips returns fewer objects than asked for;
    // stop rather than re-list the same files.
    if ((removed ?? []).length < paths.length) {
      throw new GiftVideoError(`Removed ${(removed ?? []).length} of ${paths.length} videos`);
    }
  }
  throw new GiftVideoError("Too many videos to remove in one pass");
}

/** Removes one gift's video. An object that's already gone counts as removed. */
export async function removeGiftVideo(path: string): Promise<void> {
  const { error } = await supabase.storage.from(GIFT_VIDEO_BUCKET).remove([path]);
  if (error) throw new GiftVideoError(error.message);
}

/** The Share plugin rejects with "Share canceled" when the parent closes the sheet. */
export function isShareCancel(err: unknown): boolean {
  const message = (err as { message?: unknown } | null)?.message;
  return typeof message === "string" && /cancel/i.test(message);
}

export async function giftVideoUrl(path: string): Promise<string> {
  const { data, error } = await supabase.storage.from(GIFT_VIDEO_BUCKET).createSignedUrl(path, SIGNED_URL_SECONDS);
  if (error || !data?.signedUrl) throw new GiftVideoError(error?.message ?? "No signed URL");
  return data.signedUrl;
}

function fileNameFor(path: string, giverName: string): string {
  const ext = path.split(".").pop() ?? "mp4";
  const who = giverName.replace(/[^A-Za-z0-9]+/g, "_").replace(/^_|_$/g, "") || "gift";
  return `Gift_from_${who}.${ext}`;
}

/**
 * Saves a gift video to the parent's device. On iOS the file is downloaded
 * to the cache and handed to the share sheet, whose "Save Video" puts it in
 * Photos. On the web it downloads.
 */
export async function saveGiftVideo(path: string, giverName: string): Promise<"shared" | "downloaded" | "dismissed"> {
  const url = await giftVideoUrl(path);
  const name = fileNameFor(path, giverName);

  if (Capacitor.isNativePlatform()) {
    // downloadFile streams to disk; reading a 100 MB video into base64 would
    // not fit in memory on older phones. Deprecated in favour of
    // @capacitor/file-transfer, which would be a new dependency (plan.md).
    const file = await Filesystem.downloadFile({ url, path: name, directory: Directory.Cache });
    const uri = file.path;
    if (!uri) throw new GiftVideoError("Download did not return a file");
    try {
      await Share.share({ title: name, files: [uri.startsWith("file://") ? uri : `file://${uri}`], dialogTitle: "Save video" });
      return "shared";
    } catch (err) {
      if (isShareCancel(err)) return "dismissed";
      throw err;
    } finally {
      // Up to 100 MB each: don't leave copies in the cache once shared.
      await Filesystem.deleteFile({ path: name, directory: Directory.Cache }).catch(() => undefined);
    }
  }

  const res = await fetch(url);
  if (!res.ok) throw new GiftVideoError(`Download failed (${res.status})`);
  const blob = await res.blob();
  const href = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = href;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 10_000);
  return "downloaded";
}
