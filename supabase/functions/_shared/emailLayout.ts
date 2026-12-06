// Branded HTML shell for every transactional email an edge function sends.
//
// Reproduces the look of supabase/email-templates/confirm-signup.html (the
// Supabase Auth signup email), so the emails that follow it (parental
// consent, inactivity warning, visit reminder) read as the same sender.
// Change a colour or spacing here AND in confirm-signup.html, or they drift.
//
// Hex values are deliberate: email clients can't read our CSS variables, and
// they strip <style> blocks, so everything is inline.
//
// Escaping: every plain `string` input is HTML-escaped. To pass inline markup
// (a <strong>, a link) build it with the `html` tagged template, which escapes
// each interpolated value and marks the result as already-safe `SafeHtml`.
// URLs (the CTA, `emailLink`) must be http(s); anything else throws.
//
// No Deno or remote imports, so vitest loads it directly
// (src/test/emailLayout.server.test.ts).

export const EMAIL_COLORS = Object.freeze({
  background: "#FBF8F3",
  card: "#FFFFFF",
  heading: "#2E2E38",
  intro: "#5B5B68",
  body: "#6B6B7A",
  smallPrint: "#8C8C97",
  footer: "#A4A4AD",
  divider: "#EEE7DD",
  teal: "#43B27E",
});

const FONT_STACK =
  "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";
const APP_ICON_URL = "https://graceflare.com/app-icon.png";
const POSTAL_ADDRESS = "Grace Flare LLC · 8 The Green, Suite A, Dover, DE 19901";
const DEFAULT_FOOTER_CONTACT: FooterContact = { text: "Questions?", email: "support@graceflare.com" };

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Markup that has already been escaped. Only `html` and the helpers below create it. */
export class SafeHtml {
  constructor(readonly value: string) {}
  toString(): string {
    return this.value;
  }
}

/** A plain string (escaped on render) or pre-escaped markup. */
export type HtmlContent = string | SafeHtml;

function render(content: HtmlContent): string {
  return content instanceof SafeHtml ? content.value : escapeHtml(content);
}

/** Tagged template: literal parts are trusted markup, every `${value}` is escaped. */
export function html(strings: TemplateStringsArray, ...values: HtmlContent[]): SafeHtml {
  let out = strings[0];
  values.forEach((v, i) => {
    out += render(v) + strings[i + 1];
  });
  return new SafeHtml(out);
}

/**
 * Returns the URL escaped for an href attribute. Throws unless it parses as an
 * absolute http: or https: URL, so a `javascript:` / `data:` value can never
 * reach an email.
 */
export function safeHref(href: string): string {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    throw new Error("email_invalid_url");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("email_invalid_url");
  }
  return escapeHtml(href);
}

/** An inline teal text link, for secondary links inside body copy. */
export function emailLink(href: string, label: string): SafeHtml {
  return new SafeHtml(
    `<a href="${safeHref(href)}" style="color: ${EMAIL_COLORS.teal}; text-decoration: none;">${escapeHtml(label)}</a>`,
  );
}

export interface FooterContact {
  /** Text before the address, e.g. "Questions?". Rendered verbatim (escaped). */
  text: string;
  email: string;
}

export interface BrandedEmail {
  /** The <title> element. */
  title: string;
  heading: HtmlContent;
  /** Paragraph(s) between the heading and the button. */
  intro: HtmlContent | HtmlContent[];
  /** Label/value rows shown in a cream box above the button (e.g. visit date and time). */
  details?: { label: string; value: string }[];
  cta: { href: string; label: string };
  /** Paragraph(s) after the button, above the divider. */
  bodyAfter?: HtmlContent | HtmlContent[];
  /** Paragraph(s) below the divider. */
  smallPrint?: HtmlContent | HtmlContent[];
  /** Footer contact line under the postal address. Defaults to support@. */
  footerContact?: FooterContact;
}

const EMAIL_RE = /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/;

function paragraphs(content: HtmlContent | HtmlContent[] | undefined, style: string): string {
  if (content === undefined) return "";
  const list = Array.isArray(content) ? content : [content];
  return list.map((p) => `      <p style="${style}">${render(p)}</p>\n`).join("");
}

// Body copy is left-aligned (brand rule: no centred paragraphs over two
// lines); the icon, heading, button and footer are centred as in
// confirm-signup.html.
const INTRO_STYLE = `margin: 0 0 16px; font-size: 16px; line-height: 1.5; color: ${EMAIL_COLORS.intro};`;
const BODY_STYLE = `margin: 0 0 16px; font-size: 15px; line-height: 1.55; color: ${EMAIL_COLORS.body};`;
const SMALL_STYLE = `margin: 0 0 12px; font-size: 13px; line-height: 1.5; color: ${EMAIL_COLORS.smallPrint};`;

export function renderBrandedEmail(e: BrandedEmail): string {
  const c = EMAIL_COLORS;
  const contact = e.footerContact ?? DEFAULT_FOOTER_CONTACT;
  if (!EMAIL_RE.test(contact.email)) throw new Error("email_invalid_contact");
  const contactEmail = escapeHtml(contact.email);

  const details = e.details?.length
    ? `      <div style="background-color: ${c.background}; border-radius: 12px; padding: 16px 20px; margin: 8px 0 0; font-size: 15px; line-height: 1.6; color: ${c.heading};">
${e.details
  .map((d) => `        <p style="margin: 0 0 4px;"><strong>${escapeHtml(d.label)}:</strong> ${escapeHtml(d.value)}</p>`)
  .join("\n")}
      </div>
`
    : "";

  const bodyAfter = paragraphs(e.bodyAfter, BODY_STYLE);
  const smallPrint = paragraphs(e.smallPrint, SMALL_STYLE);

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="color-scheme" content="light only" />
  <meta name="supported-color-schemes" content="light" />
  <title>${escapeHtml(e.title)}</title>
</head>
<body style="margin: 0; padding: 0; background-color: ${c.background}; font-family: ${FONT_STACK}; color: ${c.heading}; -webkit-font-smoothing: antialiased;">
  <div style="max-width: 560px; margin: 0 auto; padding: 32px 16px;">
    <div style="background-color: ${c.card}; border-radius: 16px; padding: 36px 28px; box-shadow: 0 1px 2px 0 rgba(0,0,0,0.04);">

      <div style="text-align: center; margin-bottom: 24px;">
        <img src="${APP_ICON_URL}" alt="Grace Flare" width="64" height="64" style="display: inline-block; border-radius: 14px; border: 0; outline: none; text-decoration: none;" />
      </div>

      <h1 style="margin: 0 0 16px; font-size: 24px; line-height: 1.25; font-weight: 700; text-align: center; color: ${c.heading};">${render(e.heading)}</h1>

${paragraphs(e.intro, INTRO_STYLE)}${details}
      <div style="text-align: center; margin: 28px 0 24px;">
        <a href="${safeHref(e.cta.href)}" style="display: inline-block; padding: 14px 28px; background-color: ${c.teal}; color: #FFFFFF; text-decoration: none; border-radius: 12px; font-weight: 700; font-size: 16px; min-width: 220px; text-align: center;">${escapeHtml(e.cta.label)}</a>
      </div>

${bodyAfter}${smallPrint ? `      <hr style="border: 0; border-top: 1px solid ${c.divider}; margin: 28px 0 20px;" />\n${smallPrint}` : ""}    </div>

    <p style="margin: 20px 0 0; font-size: 12px; line-height: 1.6; color: ${c.footer}; text-align: center;">
      ${escapeHtml(POSTAL_ADDRESS)}<br />
      ${escapeHtml(contact.text)} <a href="mailto:${contactEmail}" style="color: ${c.teal}; text-decoration: none;">${contactEmail}</a>
    </p>
  </div>
</body>
</html>`;
}
