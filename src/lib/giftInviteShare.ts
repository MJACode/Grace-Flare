// Sends an invite from the parent's own phone (spec 003, FR-020). Grace Flare
// never sends it and never sees who it goes to.
//   iOS app: share sheet with the card file and the text (the card is written
//            to the cache and deleted afterwards).
//   Web:     Web Share with the card where the browser allows files, else
//            copy the text and download the card, so the parent can paste and
//            attach it in email or messages. No card: Web Share with text, else copy.

import { Capacitor } from "@capacitor/core";
import { Clipboard } from "@capacitor/clipboard";
import { Directory, Filesystem } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import { isShareCancel } from "@/lib/giftVideos";

/**
 * shared: the share sheet completed. sharedTextCopied: also copied the text,
 * because some apps (WhatsApp, Instagram) keep only the card and drop the
 * message and link. dismissed: the parent closed the sheet. copied: no share
 * sheet here, so the text was copied (and the card downloaded). unavailable:
 * the browser's share sheet failed; the parent should use Copy or Email.
 */
export type InviteShareResult = "shared" | "sharedTextCopied" | "dismissed" | "copied" | "unavailable";

export interface InviteShare {
  title: string;
  text: string;
  card?: Blob | null;
}

export class InviteShareError extends Error {
  constructor(public reason: "card_save" | "share" | "copy") {
    super(reason);
    this.name = "InviteShareError";
  }
}

const CARD_FILE = "grace-flare-invite.jpg";

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1] ?? "");
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

function isAbort(err: unknown): boolean {
  return err instanceof DOMException && err.name === "AbortError";
}

async function copyText(text: string) {
  try {
    if (Capacitor.isNativePlatform()) await Clipboard.write({ string: text });
    else await navigator.clipboard.writeText(text);
  } catch {
    throw new InviteShareError("copy");
  }
}

/** Saves the card to the device's downloads (web fallback). */
export function downloadCard(card: Blob) {
  const href = URL.createObjectURL(card);
  const a = document.createElement("a");
  a.href = href;
  a.download = CARD_FILE;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(href), 10_000);
}

export async function shareInvite({ title, text, card }: InviteShare): Promise<InviteShareResult> {
  if (Capacitor.isNativePlatform()) {
    let files: string[] | undefined;
    let textCopied = false;
    if (card) {
      // Some apps keep only the image from a share; put the message and link
      // on the clipboard too so the parent can paste it.
      try {
        await Clipboard.write({ string: text });
        textCopied = true;
      } catch {
        textCopied = false;
      }
      try {
        const written = await Filesystem.writeFile({
          path: CARD_FILE,
          data: await blobToBase64(card),
          directory: Directory.Cache,
        });
        files = [written.uri];
      } catch {
        throw new InviteShareError("card_save");
      }
    }
    try {
      await Share.share({ title, text, files, dialogTitle: "Send invite" });
      return textCopied ? "sharedTextCopied" : "shared";
    } catch (err) {
      if (isShareCancel(err)) return "dismissed";
      throw new InviteShareError("share");
    } finally {
      if (files) await Filesystem.deleteFile({ path: CARD_FILE, directory: Directory.Cache }).catch(() => undefined);
    }
  }

  if (typeof navigator.share === "function") {
    const file = card ? new File([card], CARD_FILE, { type: card.type || "image/jpeg" }) : null;
    const canSendCard = !!file && !!navigator.canShare?.({ files: [file] });
    // With a card the browser can't attach, skip to copy + download so the
    // card isn't silently left out.
    if (!card || canSendCard) {
      try {
        await navigator.share(canSendCard ? { title, text, files: [file!] } : { title, text });
        return "shared";
      } catch (err) {
        if (isAbort(err)) return "dismissed";
        // The tap's permission is used up by now, so an automatic copy would
        // usually be refused. Let the parent pick Copy or Email instead.
        return "unavailable";
      }
    }
  }

  await copyText(text);
  if (card) downloadCard(card);
  return "copied";
}

/** Copies just the invite text. */
export async function copyInviteText(text: string): Promise<void> {
  await copyText(text);
}
