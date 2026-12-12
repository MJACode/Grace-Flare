// Checks for a video a giver chooses on the public gift page (spec 003). Privacy
// § 2 promises gift videos of up to 60 seconds; the server checks only type and
// size, so the length check lives here.

import { MAX_GIFT_VIDEO_BYTES, MAX_GIFT_VIDEO_SECONDS, isAllowedVideoType } from "@/lib/giftPageApi";

/** Reads a video file's length in seconds, or null if the browser can't tell. */
export function readVideoDuration(blob: Blob): Promise<number | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const el = document.createElement("video");
    el.preload = "metadata";
    let settled = false;
    // Some mobile browsers never fire either event; give up rather than hang.
    const timer = window.setTimeout(() => done(null), 5000);
    function done(v: number | null) {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      el.onloadedmetadata = null;
      el.onerror = null;
      el.removeAttribute("src");
      URL.revokeObjectURL(url);
      resolve(v);
    }
    el.onloadedmetadata = () => done(Number.isFinite(el.duration) ? el.duration : null);
    el.onerror = () => done(null);
    el.src = url;
  });
}

/**
 * Checks a chosen file against the page's limits. Returns a problem, or null.
 * `canRecordHere` is false on browsers that can't record in the page, so the
 * advice never points at a record button that isn't there.
 */
export function videoFileProblem(
  file: { type: string; size: number },
  seconds: number | null,
  canRecordHere = true,
): string | null {
  if (!isAllowedVideoType(file.type)) return "That file type won't play here. Choose an MP4, MOV or WebM video.";
  if (file.size > MAX_GIFT_VIDEO_BYTES) return "That video is over 100 MB. Choose a shorter one.";
  // Privacy § 2 promises videos of up to 60 seconds, so a length we can't
  // read is refused rather than guessed.
  if (seconds === null) {
    return canRecordHere
      ? "We couldn't check how long that video is. Try recording one here, or choose an MP4."
      : "We couldn't check how long that video is. Try a different video, or an MP4.";
  }
  if (seconds > MAX_GIFT_VIDEO_SECONDS + 0.5) {
    return `Videos can be up to ${MAX_GIFT_VIDEO_SECONDS} seconds. That one is ${Math.round(seconds)} seconds.`;
  }
  return null;
}

/** Seconds as minutes and seconds: 60 -> "1:00", 9 -> "0:09". */
export function formatTimeLeft(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
