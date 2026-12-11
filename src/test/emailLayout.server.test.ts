import { describe, expect, it } from "vitest";

import {
  emailLink,
  escapeHtml,
  html,
  renderBrandedEmail,
  safeHref,
} from "../../supabase/functions/_shared/emailLayout";
import {
  inactiveWarningEmailHtml,
  visitReminderEmailHtml,
  vpcConsentEmailHtml,
} from "../../supabase/functions/_shared/emailTemplates";

// Locks the branded email shell shared by send-vpc-email,
// inactive-account-purge and send-visit-reminder-email (same
// import-from-_shared pattern as requestFeature.server.test.ts). Copy is
// asserted on the rendered text (DOMParser, jsdom), so entity-encoded
// apostrophes still count as the original wording.

const OLD_BLUE = /#2563eb/i;

function parse(markup: string): Document {
  return new DOMParser().parseFromString(markup, "text/html");
}

function text(markup: string): string {
  return (parse(markup).body.textContent ?? "").replace(/\s+/g, " ").trim();
}

const base = {
  title: "Title",
  heading: "Heading",
  intro: "Intro",
  cta: { href: "https://graceflare.com/x?a=1&b=2", label: "Go" },
};

describe("renderBrandedEmail", () => {
  it("escapes HTML in heading, intro, details, body and small print", () => {
    const evil = `<a href="https://evil.example">tap me</a><script>alert(1)</script>`;
    const out = renderBrandedEmail({
      ...base,
      title: evil,
      heading: evil,
      intro: [evil, evil],
      details: [{ label: evil, value: evil }],
      bodyAfter: evil,
      smallPrint: evil,
    });
    const doc = parse(out);
    expect(doc.querySelectorAll("script")).toHaveLength(0);
    expect(doc.querySelector('a[href="https://evil.example"]')).toBeNull();
    expect(out).toContain(escapeHtml(evil));
    expect(doc.querySelector("h1")?.textContent).toBe(evil);
  });

  it("escapes values interpolated into the html template but keeps its markup", () => {
    const frag = html`<strong>${"<b>x</b> & 'y'"}</strong>`;
    expect(frag.value).toBe("<strong>&lt;b&gt;x&lt;/b&gt; &amp; &#39;y&#39;</strong>");
  });

  it("preserves the CTA href exactly", () => {
    const doc = parse(renderBrandedEmail(base));
    const cta = Array.from(doc.querySelectorAll("a")).find((a) => a.textContent === "Go");
    expect(cta?.getAttribute("href")).toBe(base.cta.href);
  });

  it.each([
    "javascript:alert(1)",
    " javascript:alert(1)",
    "JAVASCRIPT:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "mailto:a@b.co",
    "/relative/path",
    "not a url",
  ])("rejects non-http(s) CTA href %s", (href) => {
    expect(() => renderBrandedEmail({ ...base, cta: { href, label: "Go" } })).toThrow("email_invalid_url");
    expect(() => emailLink(href, "x")).toThrow("email_invalid_url");
    expect(() => safeHref(href)).toThrow("email_invalid_url");
  });

  it("cannot break out of the href attribute", () => {
    const href = `https://graceflare.com/"onmouseover="alert(1)`;
    const doc = parse(renderBrandedEmail({ ...base, cta: { href, label: "Go" } }));
    const cta = Array.from(doc.querySelectorAll("a")).find((a) => a.textContent === "Go");
    expect(cta?.getAttribute("onmouseover")).toBeNull();
    expect(cta?.getAttribute("href")).toBe(href);
  });

  it("renders the brand shell and the default support footer", () => {
    const out = renderBrandedEmail(base);
    for (const hex of ["#FBF8F3", "#43B27E", "#2E2E38", "#5B5B68"]) expect(out).toContain(hex);
    expect(out).toContain('<meta name="color-scheme" content="light only" />');
    const doc = parse(out);
    expect(doc.querySelector("img")?.getAttribute("src")).toBe("https://graceflare.com/app-icon.png");
    expect(doc.querySelector("img")?.getAttribute("alt")).toBe("Grace Flare");
    expect(doc.querySelector('a[href="mailto:support@graceflare.com"]')).not.toBeNull();
    expect(text(out)).toContain("Grace Flare LLC · 8 The Green, Suite A, Dover, DE 19901");
    // No small print, no divider.
    expect(doc.querySelector("hr")).toBeNull();
  });

  it("rejects a malformed footer contact email", () => {
    expect(() =>
      renderBrandedEmail({ ...base, footerContact: { text: "Q?", email: `x"@y.co` } }),
    ).toThrow("email_invalid_contact");
  });
});

describe("vpcConsentEmailHtml", () => {
  const url = "https://graceflare.com/vpc-confirm?token=abc123";
  const out = vpcConsentEmailHtml(url, 72);

  it("keeps the original copy", () => {
    const t = text(out);
    for (const s of [
      "Confirm parental consent",
      "Before you can add a child profile to Grace Flare, U.S. children's-privacy law (COPPA) asks us to confirm a second time, on a separate click, that you are the parent or legal guardian.",
      "This link expires in 72 hours. If you didn't sign up for Grace Flare or didn't request this, ignore this email and we'll delete the pending account after 30 days.",
      "You can withdraw this consent at any time by deleting your child's profile or your account in Grace Flare, or by emailing coppa@graceflare.com.",
      "Grace Flare LLC · 8 The Green, Suite A, Dover, DE 19901",
      "Children's-privacy questions: coppa@graceflare.com",
    ]) {
      expect(t).toContain(s);
    }
  });

  it("links the button to the confirm URL, uses the coppa contact, and drops the old blue", () => {
    const doc = parse(out);
    const cta = Array.from(doc.querySelectorAll("a")).find((a) => a.textContent === "Confirm parental consent");
    expect(cta?.getAttribute("href")).toBe(url);
    expect(doc.querySelector('a[href="mailto:coppa@graceflare.com"]')).not.toBeNull();
    expect(out).not.toMatch(OLD_BLUE);
  });
});

describe("inactiveWarningEmailHtml", () => {
  const out = inactiveWarningEmailHtml("https://graceflare.com", "December 29, 2026");

  it("keeps the original copy", () => {
    const t = text(out);
    for (const s of [
      "Your Grace Flare account will be deleted in 30 days",
      "You haven't signed in to Grace Flare in over 24 months. Per our Privacy Policy, we delete inactive accounts to keep our data minimal.",
      "Your account and all child records will be permanently deleted on December 29, 2026.",
      "To keep your account, just sign in any time before that date. No further action is needed.",
      "Sign in to keep my account",
      "Want to delete now or export your data first? Use the privacy request form.",
      "Privacy questions: privacy@graceflare.com",
    ]) {
      expect(t).toContain(s);
    }
  });

  it("links sign-in and the privacy request form (teal), and drops the old blue", () => {
    const doc = parse(out);
    expect(doc.querySelector('a[href="https://graceflare.com/auth"]')?.textContent).toBe("Sign in to keep my account");
    const form = doc.querySelector('a[href="https://graceflare.com/rights-request"]');
    expect(form?.textContent).toBe("privacy request form");
    expect(form?.getAttribute("style")).toContain("#43B27E");
    expect(doc.querySelector("strong")?.textContent).toBe(
      "Your account and all child records will be permanently deleted on December 29, 2026.",
    );
    expect(out).not.toMatch(OLD_BLUE);
  });
});

describe("visitReminderEmailHtml", () => {
  const v = {
    childName: "Ava",
    visitWord: "well-child visit",
    window: "in 7 days",
    date: "Monday, December 7, 2026",
    time: "9:30 AM EST",
    doctorName: "Dr. Patel",
    location: "Maple Pediatrics",
    recordsUrl: "https://graceflare.com/dashboard/medical",
  };

  it("keeps the original copy", () => {
    const t = text(visitReminderEmailHtml(v));
    for (const s of [
      "Ava's well-child visit is in 7 days",
      "A quick heads-up so you have time to prep your questions and gather any records the provider may need.",
      "Date: Monday, December 7, 2026",
      "Time: 9:30 AM EST",
      "Provider: Dr. Patel",
      "Location: Maple Pediatrics",
      "Open visit prep",
      "You're getting this because you turned on email reminders for this visit. You can switch them off in the visit's row inside Records.",
      "Questions: hello@graceflare.com",
    ]) {
      expect(t).toContain(s);
    }
  });

  it("omits provider and location rows when absent", () => {
    const t = text(visitReminderEmailHtml({ ...v, doctorName: null, location: undefined }));
    expect(t).not.toContain("Provider:");
    expect(t).not.toContain("Location:");
  });

  it("escapes user-controlled names and drops the old blue", () => {
    const evil = `<a href="https://evil.example">tap me</a>`;
    const out = visitReminderEmailHtml({ ...v, childName: evil, doctorName: evil, location: evil });
    const doc = parse(out);
    expect(doc.querySelector('a[href="https://evil.example"]')).toBeNull();
    expect(doc.querySelector("h1")?.textContent).toBe(`${evil}'s well-child visit is in 7 days`);
    expect(doc.querySelector('a[href="https://graceflare.com/dashboard/medical"]')?.textContent).toBe("Open visit prep");
    expect(out).not.toMatch(OLD_BLUE);
  });
});
