import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { MCP_READ_CATEGORIES } from "@/lib/mcpReadCategories";

// Stay in sync with the consent screen + the MCP server tool list.
const MCP_CATEGORY_LIST = MCP_READ_CATEGORIES.map((c) => c.label.toLowerCase()).join(", ");

interface Subprocessor {
  name: string;
  purpose: string;
  dataCategories: string;
  location: string;
  transferMechanism: string;
  website: string;
}

const SUBPROCESSORS: Subprocessor[] = [
  {
    name: "Supabase, Inc.",
    purpose: "Authentication, Postgres database, file storage, and edge functions that power Grace Flare.",
    dataCategories: "All account, child profile, tracking, gift (including gift videos and what givers enter on a gift page), saved chat history, and technical data described in Privacy Policy § 2.",
    location: "United States",
    transferMechanism: "Direct U.S.-based processing. EU/EEA and UK users are not currently served (geo-block at signup).",
    website: "https://supabase.com",
  },
  {
    name: "Anthropic, PBC",
    purpose: "AI provider for daily briefings, weekly insights, Word Journal speech insights, pediatrician visit-prep question suggestions, weekly solids meal ideas (Meal Plan), and the Flare+ weekly plans (Speech Class, Weekly Play Plan, and Sign Language).",
    dataCategories: `Depends on feature. Briefings / weekly insights: child first name, age, the relevant logged activity, selected interests and temperament, and up to 20 saved AI-memory notes. Word Journal insights: child first name, age, and up to 30 recently logged words. Visit Prep: child first name, age and prematurity status, visit date and type, 30-day sleep/feeding/diaper summaries, recent temperature, illness, and growth records, open milestone topics, existing reminder-list text, and saved child notes. Speech Class: child first name, age (corrected if premature), and up to 30 recent Word Journal entries. Weekly Play Plan: child first name, age (corrected if premature), selected interests and temperament, and titles of recently tried curated activities. Sign Language plan: child age in months (corrected if premature) and, for each built-in sign, its progress, whether it is a focus sign and for how many days, and how many of the last 28 days it was modeled; no name, birth date, or notes. Meal Plan: child age in months (corrected if premature), how the family offers solids (baby-led, spoon-fed, or a mix), and the foods from Grace Flare's built-in food list that suit that age, whose allergens are marked as introduced with no reaction noted, and that the family hasn't chosen to leave out (food names can show which allergens the child already eats; no separate allergen list, no avoid list, and nothing says why a food was left out); no name, birth date, or notes. Data Grace Flare sends to Anthropic is not used to train models. Data processed for Grace Flare is retained by Anthropic for a limited period of safety/abuse review per its Usage Policy, then deleted.`,
    location: "United States",
    transferMechanism: "Direct U.S.-based processing under a Data Processing Addendum accepted May 8, 2026. SCCs Module Two and Module Three (Decision 2021/914) plus UK and Swiss addenda are incorporated for any future cross-border transfer — see Privacy Policy § 4.",
    website: "https://www.anthropic.com",
  },
  {
    name: "Resend Software, Inc.",
    purpose: "Transactional email delivery (parental-consent confirmations under COPPA, account notifications).",
    dataCategories: "Account email address, full name, and the body of the email being sent.",
    location: "United States",
    transferMechanism: "Direct U.S.-based processing.",
    website: "https://resend.com",
  },
  {
    name: "api.country.is (Aiden Bishop)",
    purpose: "Anonymous, IP-based country lookup at the signup page to apply Grace Flare's EEA / UK geographic restriction. Called once per session.",
    dataCategories: "Visitor IP address. No cookie or persistent identifier is set. Only the ISO-3166 country code is returned to Grace Flare; the IP is not stored.",
    location: "United States (Cloudflare-fronted)",
    transferMechanism: "Single-purpose lookup; no personal data stored or used for further processing.",
    website: "https://api.country.is",
  },
];

export default function SubprocessorsPage() {
  return (
    <div className="min-h-screen bg-background px-4 py-8 max-w-2xl mx-auto">
      <Link to="/privacy" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground mb-6">
        <ArrowLeft className="w-4 h-4" /> Back to Privacy Policy
      </Link>

      <div className="space-y-1 mb-6">
        <h1 className="font-display text-2xl font-bold">Subprocessors</h1>
        <p className="text-xs text-muted-foreground">
          Effective: May 8, 2026 · Last reviewed: December 11, 2026
        </p>
      </div>

      <div className="space-y-6 text-sm leading-relaxed text-foreground/80">
        <section>
          <p>
            Grace Flare LLC engages the following service providers ("subprocessors")
            to operate the service. Each subprocessor processes personal information
            only on our instructions, under a written data-processing agreement.
            We will give at least <strong>30 days' notice</strong> before adding or
            replacing a subprocessor; you may object during that window by emailing{" "}
            <a href="mailto:privacy@graceflare.com" className="text-primary underline">
              privacy@graceflare.com
            </a>
            .
          </p>
        </section>

        <section className="space-y-4">
          {SUBPROCESSORS.map((sp) => (
            <div key={sp.name} className="rounded-xl border border-border bg-card p-4 space-y-2">
              <div className="flex items-start justify-between gap-3">
                <h2 className="font-semibold text-foreground">{sp.name}</h2>
                <a
                  href={sp.website}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-primary underline shrink-0"
                >
                  Website
                </a>
              </div>
              <dl className="space-y-1.5 text-xs">
                <div className="grid grid-cols-[100px_1fr] gap-x-3">
                  <dt className="text-muted-foreground font-medium">Purpose</dt>
                  <dd className="text-foreground/80">{sp.purpose}</dd>
                </div>
                <div className="grid grid-cols-[100px_1fr] gap-x-3">
                  <dt className="text-muted-foreground font-medium">Data</dt>
                  <dd className="text-foreground/80">{sp.dataCategories}</dd>
                </div>
                <div className="grid grid-cols-[100px_1fr] gap-x-3">
                  <dt className="text-muted-foreground font-medium">Location</dt>
                  <dd className="text-foreground/80">{sp.location}</dd>
                </div>
                <div className="grid grid-cols-[100px_1fr] gap-x-3">
                  <dt className="text-muted-foreground font-medium">Transfers</dt>
                  <dd className="text-foreground/80">{sp.transferMechanism}</dd>
                </div>
              </dl>
            </div>
          ))}
        </section>

        {/* LEGAL: assistants a parent connects are not subprocessors (2026-12-10) */}
        <section>
          <h2 className="font-semibold text-foreground mb-2">Assistants you connect yourself (not subprocessors)</h2>
          <p>
            If you use the optional AI Assistant integration, your own assistant, such as Claude (Anthropic), ChatGPT
            (OpenAI) or Grok (xAI), can read your child's tracked logs ({MCP_CATEGORY_LIST}) over a read-only
            connection you approve. That provider acts for you under your own agreement and settings with it,
            including any model-training setting, not for Grace Flare, so it is not listed above. See Privacy Policy § 4.
          </p>
        </section>

        {/* LEGAL: sign-in providers are not subprocessors (2026-12-11) */}
        <section>
          <h2 className="font-semibold text-foreground mb-2">Sign-in providers you choose (not subprocessors)</h2>
          <p>
            If you sign in with Google or Apple, that provider confirms who you are under your own account with it and
            sends us your name (Apple, only if you choose), email address and a unique account ID. It acts for you, not
            for Grace Flare, and receives no child records from us, so it is not listed above. If you use Apple's
            "Hide My Email", our emails to you reach your inbox through Apple's relay. See Privacy Policy § 2 and § 5.
          </p>
        </section>

        <section>
          <h2 className="font-semibold text-foreground mb-2">Get notified of changes</h2>
          <p>
            To receive email notifications of subprocessor changes, send a request to{" "}
            <a href="mailto:privacy@graceflare.com" className="text-primary underline">
              privacy@graceflare.com
            </a>{" "}
            with the subject "Subprocessor notifications."
          </p>
        </section>

        <section>
          <h2 className="font-semibold text-foreground mb-2">Questions</h2>
          <p>
            Privacy questions:{" "}
            <a href="mailto:privacy@graceflare.com" className="text-primary underline">
              privacy@graceflare.com
            </a>
            . Children's-privacy (COPPA) requests:{" "}
            <a href="mailto:coppa@graceflare.com" className="text-primary underline">
              coppa@graceflare.com
            </a>
            .
          </p>
        </section>
      </div>
    </div>
  );
}
