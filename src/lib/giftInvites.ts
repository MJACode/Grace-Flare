// Invites for a Baby Future Fund gift page (spec 003, User Story 6, FR-019–FR-023).
// The parent writes an invite for an occasion and sends it from their own
// phone. Nothing here is stored or sent by Grace Flare: these helpers only
// build text and a link.

import { OCCASION_LABELS, isOccasion, type GiftOccasion } from "@/lib/gifts";

export const INVITE_OCCASIONS = Object.keys(OCCASION_LABELS) as GiftOccasion[];
export const MAX_EVENT_NAME = 60;
export const MAX_INVITE_MESSAGE = 600;

export interface InviteDetails {
  /** The gift page's display name: what relatives already see on the page. */
  name: string;
  occasion: GiftOccasion;
  eventName?: string;
  /** yyyy-mm-dd from a date input, or empty. */
  eventDate?: string;
}

/**
 * The gift page link tagged with an occasion: `/gift/<token>?for=birthday` (FR-021),
 * or for a saved event `/gift/<token>?e=<event id>&for=birthday`.
 */
export function inviteUrl(pageUrl: string, occasion: GiftOccasion, eventId?: string | null): string {
  const u = new URL(pageUrl);
  if (eventId) u.searchParams.set("e", eventId);
  if (isOccasion(occasion)) u.searchParams.set("for", occasion);
  return u.toString();
}

/** "2027-03-14" -> "Sunday, March 14". Read as a local date, never shifted by time zone. */
export function formatEventDate(iso: string | undefined): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? "");
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (Number.isNaN(d.getTime()) || d.getMonth() !== Number(m[2]) - 1) return null;
  return d.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
}

function clean(s: string | undefined): string {
  return (s ?? "").trim().replace(/\s+/g, " ");
}

/** Big line on the card: the event name if given, else one per occasion. */
export function cardHeadline(d: InviteDetails): string {
  const event = clean(d.eventName);
  if (event) return event;
  const name = clean(d.name);
  switch (d.occasion) {
    case "birthday":
      return `${name}'s birthday`;
    case "holiday":
      return "Happy holidays";
    case "baby_shower":
      return `Welcome, ${name}`;
    default:
      return `For ${name}`;
  }
}

/** The short line every card carries (FR-023). */
export function cardFutureLine(name: string): string {
  return `Give to ${clean(name)}'s future`;
}

/** Says what the link is and where the money goes, so an unfamiliar link reads as safe. */
export function inviteLinkLine(name: string): string {
  return `The link opens ${clean(name)}'s gift page on Grace Flare. Gifts go straight to us, never through the app.`;
}

/** Email subject and share title: the event when there is one, so it leads with the invitation. */
export function inviteSubject(d: Pick<InviteDetails, "name" | "eventName">): string {
  return clean(d.eventName) || `A note from ${clean(d.name)}'s family`;
}

/**
 * The starting message for an occasion (fully editable). Warm and short, with
 * no suggested amounts and no pressure (Constitution I).
 */
export function inviteTemplate(d: InviteDetails): string {
  const name = clean(d.name);
  const event = clean(d.eventName);
  const date = formatEventDate(d.eventDate);
  const when = date ? ` on ${date}` : "";

  let opening: string;
  switch (d.occasion) {
    case "birthday":
      opening = event ? `You're invited to ${event}${when}!` : `We're celebrating ${name}'s birthday${when}!`;
      break;
    case "holiday":
      opening = event
        ? `Join us for ${event}${when}. Happy holidays from all of us and ${name}!`
        : `Happy holidays from all of us and ${name}!`;
      break;
    case "baby_shower":
      opening = event
        ? `You're invited to ${event}${when}! We can't wait to welcome ${name}.`
        : `We can't wait to welcome ${name}!${date ? ` The shower is on ${date}.` : ""}`;
      break;
    case "just_because":
      opening = event ? `We'd love to see you at ${event}${when}.` : `We've been thinking about how lucky ${name} is to have you.`;
      break;
    default:
      opening = event ? `You're invited to ${event}${when}!` : `A note from ${name}'s family.`;
  }

  return [
    opening,
    `Instead of more things, we're saving for ${name}'s future. If you'd like to give, the link below shows how, and you can leave a note or a short video for ${name} too.`,
    inviteLinkLine(name),
    "No gift needed. Your love means the most.",
  ].join(" ");
}

/** The text that goes with the share: the parent's message, then the tagged link. */
export function inviteShareText(message: string, url: string): string {
  const m = message.trim();
  return m ? `${m}\n\n${url}` : url;
}

/** A mailto: link for the web fallback. */
export function inviteMailto(subject: string, body: string): string {
  return `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
