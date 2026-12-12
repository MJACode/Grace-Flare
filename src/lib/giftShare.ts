import { Capacitor } from "@capacitor/core";
import { Clipboard } from "@capacitor/clipboard";
import { Share } from "@capacitor/share";
import { inviteLinkLine, inviteSubject } from "@/lib/giftInvites";

export type ShareGiftResult = "shared" | "copied" | "dismissed";

export function buildGiftShareMessage(displayName: string, url: string): string {
  return `If you'd like to give ${displayName} a gift for the future, here's how. ${inviteLinkLine(displayName)} ${url}`;
}

/** Same fallbacks as shareInvite: native sheet, Web Share, then clipboard. */
export async function shareGiftPage(displayName: string, url: string): Promise<ShareGiftResult> {
  const text = buildGiftShareMessage(displayName, url);
  const title = inviteSubject({ name: displayName });
  if (Capacitor.isNativePlatform()) {
    try {
      await Share.share({ title, text, url, dialogTitle: "Share gift page" });
      return "shared";
    } catch {
      return "dismissed";
    }
  }
  if (navigator.share) {
    try {
      await navigator.share({ title, text, url });
      return "shared";
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return "dismissed";
    }
  }
  await navigator.clipboard.writeText(text);
  return "copied";
}

export async function copyGiftLink(url: string): Promise<void> {
  if (Capacitor.isNativePlatform()) await Clipboard.write({ string: url });
  else await navigator.clipboard.writeText(url);
}
