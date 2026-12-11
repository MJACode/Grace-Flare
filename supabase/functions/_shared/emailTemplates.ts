// HTML bodies for the edge-function emails, built on the branded shell in
// emailLayout.ts. Subjects and plain-text bodies stay in each function's
// index.ts; if you change copy here, change the plain-text twin there too.
//
// Every dynamic value (child / provider / location names, dates, URLs) goes
// through the layout's escaping, so none of these builders interpolate raw
// strings into markup.
//
// No Deno or remote imports, so vitest loads it directly
// (src/test/emailLayout.server.test.ts).

import { emailLink, html, renderBrandedEmail } from "./emailLayout.ts";

/** send-vpc-email: the COPPA email-plus second confirmation. */
/**
 * How to withdraw VPC consent (legal review 2026-12-11). Used verbatim in both
 * the HTML and plain-text bodies of send-vpc-email. Same contact and routes as
 * PrivacyPage's Verifiable Parental Consent paragraph.
 */
export const VPC_WITHDRAW_CONSENT =
  "You can withdraw this consent at any time by deleting your child's profile or your account in Grace Flare, or by emailing coppa@graceflare.com.";

export function vpcConsentEmailHtml(confirmUrl: string, ttlHours: number): string {
  return renderBrandedEmail({
    title: "Confirm parental consent for Grace Flare",
    heading: "Confirm parental consent",
    intro:
      "Before you can add a child profile to Grace Flare, U.S. children's-privacy law (COPPA) asks us to confirm a second time, on a separate click, that you are the parent or legal guardian.",
    cta: { href: confirmUrl, label: "Confirm parental consent" },
    bodyAfter: VPC_WITHDRAW_CONSENT,
    smallPrint: `This link expires in ${ttlHours} hours. If you didn't sign up for Grace Flare or didn't request this, ignore this email and we'll delete the pending account after 30 days.`,
    footerContact: {
      // The address line above already names Grace Flare LLC (founder, 2026-11-29).
      text: "Children's-privacy questions:",
      email: "coppa@graceflare.com",
    },
  });
}

/** inactive-account-purge: the 30-day warning before a 24-month-inactive account is deleted. */
export function inactiveWarningEmailHtml(appUrl: string, deletionDate: string): string {
  return renderBrandedEmail({
    title: "Your Grace Flare account will be deleted in 30 days",
    heading: "Your Grace Flare account will be deleted in 30 days",
    intro: [
      "You haven't signed in to Grace Flare in over 24 months. Per our Privacy Policy, we delete inactive accounts to keep our data minimal.",
      html`<strong>Your account and all child records will be permanently deleted on ${deletionDate}.</strong>`,
      "To keep your account, just sign in any time before that date. No further action is needed.",
    ],
    cta: { href: `${appUrl}/auth`, label: "Sign in to keep my account" },
    bodyAfter: html`Want to delete now or export your data first? Use the ${emailLink(
      `${appUrl}/rights-request`,
      "privacy request form",
    )}.`,
    footerContact: {
      text: "Privacy questions:",
      email: "privacy@graceflare.com",
    },
  });
}

export interface VisitReminderEmail {
  childName: string;
  /** e.g. "well-child visit" or "visit". */
  visitWord: string;
  /** "tomorrow" or "in 7 days". */
  window: string;
  date: string;
  time: string;
  doctorName?: string | null;
  location?: string | null;
  recordsUrl: string;
}

/** send-visit-reminder-email: the opt-in 7-day / 1-day checkup reminder. */
export function visitReminderEmailHtml(v: VisitReminderEmail): string {
  const heading = `${v.childName}'s ${v.visitWord} is ${v.window}`;
  const details = [
    { label: "Date", value: v.date },
    { label: "Time", value: v.time },
  ];
  if (v.doctorName) details.push({ label: "Provider", value: v.doctorName });
  if (v.location) details.push({ label: "Location", value: v.location });
  return renderBrandedEmail({
    title: heading,
    heading,
    intro:
      "A quick heads-up so you have time to prep your questions and gather any records the provider may need.",
    details,
    cta: { href: v.recordsUrl, label: "Open visit prep" },
    smallPrint:
      "You're getting this because you turned on email reminders for this visit. You can switch them off in the visit's row inside Records.",
    footerContact: {
      text: "Questions:",
      email: "hello@graceflare.com",
    },
  });
}
