# Legal Review Log — Grace Flare LLC

This file is the chronological record of every legal-review pass conducted on
Grace Flare's user-visible legal text (Privacy Policy, Terms of Service, FAQ),
its consent flows (COPPA email-plus VPC, COPPA direct-notice modal,
partner-invitee consent), and any code that materially affects the promises
those documents make to users.

**It is the FTC / state-AG paper trail.** If a regulator ever asks "when did
you review your COPPA flow and what did you find?", this is the answer.

## Reviewer

All entries below are pre-reviews by the in-house `legal` agent
(`.claude/agents/legal.md`) — an AI legal advisor with working knowledge of
COPPA (16 CFR Part 312, including the 2025 amendments), HIPAA applicability,
GDPR / UK-GDPR / CCPA-CPRA, and FTC Act § 5 deceptive-practice doctrine. The
agent is **not** a substitute for licensed counsel, and the company has
explicitly accepted in-house-only review as the standard for v1. If Grace
Flare ever raises institutional capital or expands outside the U.S., these
reviews should be re-validated by outside counsel admitted in Delaware
(governing law) and California (likely largest user base / strictest
children's-privacy regime).

## How to use this log

When making any change that touches Privacy / Terms / FAQ text, COPPA flows,
data-retention behavior, deletion behavior, subprocessor list, geo-block, or
any consent surface:

1. Dispatch the `legal` agent with the scope of the change.
2. Apply any P0 redlines they surface; capture P1/P2 as follow-ups.
3. Append an entry to this file with date, scope, agent's risk levels, and
   resolution.
4. If the change moves any code that touched a promise made in the policy
   text, link the code commit hash and the policy-text commit hash so the
   "moved in lockstep" property is provable.

Format for new entries:

```
## YYYY-MM-DD — <short title>

**Scope:** <files / features reviewed>
**Trigger:** <what change caused this review>
**Risk levels surfaced:**
- P0: <must-fix items, with how each was resolved>
- P1: <should-fix items>
- P2: <nice-to-have>
**Code refs:** <commit hash(es)>
**Outstanding:** <items deferred to a later review>
```

---

## 2026-05-06 — Initial bucket-1 redlines on Privacy, Terms, FAQ

**Scope:** First end-to-end pass on `src/pages/PrivacyPage.tsx`,
`src/pages/TermsPage.tsx`, `src/pages/FAQPage.tsx`.

**Trigger:** Pre-launch hardening.

**Key changes applied:** Locked decisions baked in — Grace Flare LLC as
Delaware operator, AAA arbitration with class-action waiver and 30-day
opt-out, liability cap (greater of $100 or fees paid in last 12 months),
governing law Delaware / venue New Castle County, EEA/UK geo-block at
signup for v1, 24-month inactive-account auto-purge, 30-day backup
retention, COPPA email-plus VPC method.

**Risk levels surfaced:**
- P0: COPPA VPC was originally a single-checkbox; flagged as not a
  § 312.5(b)(2) method standing alone. Required a real verifiable
  mechanism. Resolved May 7 with email-plus implementation.
- P0: Privacy and Terms named "TBD" as the legal entity; required an actual
  registered entity. Resolved with Grace Flare LLC, Delaware.
- P1: Subprocessor list belonged on a stable URL, not buried in policy
  prose. Resolved May 7 with `/subprocessors` page.
- P1: Rights-request mechanism was promised but had no UI. Resolved May 7
  with `/rights-request` form + `rights_requests` audit table.

**Code refs:** Squashed into `952920f` on main.

**Outstanding (resolved later):** Email-plus implementation, attested
direct-notice modal, partner-invitee consent moment, rights inbox,
inactive-account purge cron, audited `delete_user_account`, EEA/UK
geo-block.

---

## 2026-05-07 — May-2026 implementation wave T1–T8

**Scope:** Full review of the implementation that backs the May-6 policy
text. Files touched: `supabase/migrations/20260507000000_vpc_email_plus.sql`,
`20260507010000_audit_delete_user_account.sql`,
`20260507020000_partner_invitee_consent.sql`,
`20260507030000_rights_requests.sql`,
`20260507040000_inactive_account_purge.sql`,
`20260507050000_cron_jobs_use_vault.sql`;
edge functions `send-vpc-email`, `inactive-account-purge`;
frontend `CoppaDirectNotice.tsx`, `VpcGateMessage.tsx`, `VpcConfirmPage.tsx`,
`AddChildDialog.tsx`, `OnboardingWizard.tsx`, `AcceptInvite.tsx`,
`SubprocessorsPage.tsx`, `RightsRequestPage.tsx`, `geoBlock.ts`,
`useGeoBlock.ts`, `Auth.tsx`.

**Trigger:** Implementing the policy promises in code.

**Key changes:**
- COPPA email-plus VPC end-to-end: signup confirmation (email #1) → 24h
  dwell (later removed; see 2026-05-08) → Add-Child triggers a second
  confirmation email → click stamps `vpc_completed_at` → BEFORE INSERT
  trigger on `public.children` blocks rows until VPC complete.
- Direct-notice modal at Add Child (16 CFR § 312.4(c)).
- Partner-invitee consent moment: invitee must check Privacy/Terms box;
  `accept_partner_invitation` RPC stamps `partner_access.consent_acknowledged_at`.
- Rights-request public form with per-requester RLS.
- Inactive-account auto-purge: 24-month inactivity warning, 30-day grace,
  then `_purge_user_data(uid)` helper. Daily cron at 02:30 UTC.
- `delete_user_account()` audited to delete from all 15 parent_id-referencing
  tables, purge `feedback-screenshots` and `milestone-photos` Storage
  prefixes, then `profiles` and `auth.users`.
- EEA/UK geo-block at signup via best-effort IP geolocation (api.country.is).
- pg_cron jobs migrated from `current_setting()` to Supabase Vault.

**Risk levels surfaced:**
- P0: `delete_user_account()` Storage purge needed end-to-end test in dev
  before going live with the Privacy § 7 / § 8 deletion promise. **Still
  outstanding as of 2026-05-08.**
- P1: Anthropic DPA must confirm "no training" + 30-day abuse-monitoring
  cap + SCCs + ≤72h breach notification before public launch. **Still
  outstanding as of 2026-05-08.**
- P1: Verify Supabase project tier matches the 30-day backup-rotation
  claim in Privacy § 8.

**Code refs:** Squashed into `952920f` on main.

---

## 2026-05-08 (morning) — Vault-cron migration + DE registered agent address

**Scope:** `supabase/migrations/20260508000000_check_notifications_cron_vault.sql`,
`src/pages/PrivacyPage.tsx` § 1, `src/pages/TermsPage.tsx` § 14, `CLAUDE.md`.

**Trigger:** Ops hygiene + filling the `[REGISTERED AGENT ADDRESS — TBD]`
placeholder with the actual Northwest Registered Agent address.

**Key changes:**
- `check-notifications-every-3h` cron rebuilt to read service_role key from
  Supabase Vault (same pattern as `inactive-account-purge-daily` and
  `reactivate-nudge-3x-daily`), removing a hardcoded LEGACY anon JWT from
  the cron command body. JWT-rotation safety + key-leak hygiene.
- Privacy § 1 and Terms § 14 now name the registered agent:
  *c/o Northwest Registered Agent, 8 The Green, Suite A, Dover, DE 19901.*

**Risk levels surfaced:** None new. Both items were tracked as P1 in CLAUDE.md
already.

**Code refs:** Commit `7050249` on main.

---

## 2026-05-08 (afternoon) — Auth.tsx PKCE-mismatch UX fix

**Scope:** `src/pages/Auth.tsx`.

**Trigger:** Smoke-test surfaced a misleading "link expired" toast when the
email-confirmation link is opened on a different browser than initiated
signup (PKCE `code_verifier` mismatch). The email IS confirmed by Supabase's
`/verify` endpoint server-side regardless; the exchange-for-session merely
fails to establish a same-device session.

**Key changes:**
- Replaced the misleading "expired" toast with `"Email confirmed! Please
  sign in below to continue."`
- Fixed a coupled bug where `setVerifying(false)` was never called on the
  success path, leaving the user stuck on "Verifying your email…" forever.

**Risk levels surfaced:**
- P1 (UX, not legal): the prior copy was *technically* deceptive — the user
  was told the link was expired when in fact their email was confirmed. Not
  a § 5 issue (no monetary harm, no consent issue) but worth fixing.

**Code refs:** Commit `5e29c6f` on main.

---

## 2026-05-08 (afternoon) — VPC zero-dwell + typed-name attestation

**Scope:** `src/lib/vpcGate.ts`, `src/components/VpcGateMessage.tsx`,
`src/pages/VpcConfirmPage.tsx`, `src/pages/PrivacyPage.tsx` § 6,
`src/components/CoppaDirectNotice.tsx`,
`supabase/functions/send-vpc-email/index.ts`,
`supabase/migrations/20260508010000_vpc_zero_dwell_and_attestation.sql`.

**Trigger:** Founder asked whether the 24-hour dwell between email #1 and
email #2 is statutorily required. In-house `legal` agent confirmed it is
**not** — the word "delayed" appears only in FTC staff Q&A, not in
16 CFR § 312.5(b)(2)(ii). The two-confirmation requirement remains; the
specific delay does not.

**Key changes:**
- Migration `20260508010000_vpc_zero_dwell_and_attestation.sql` — adds
  `coppa_attestation_signed_name`, `coppa_attestation_signed_at`,
  `coppa_attestation_ip` to `profiles`; replaces
  `complete_vpc_second_confirmation()` to drop the `interval '24 hours'`
  check.
- Edge function `send-vpc-email` redeployed (v3) with `MIN_DELAY_HOURS`
  removed and HTML/text email bodies rewritten to drop the now-false
  "yesterday" reference.
- Frontend: `MIN_DELAY_MS` removed from `vpcGate.ts`; `too_soon` variant
  removed from `VpcGateStatus` and from `VpcGateMessage` and
  `VpcConfirmPage`; the "Come back tomorrow" copy is gone.
- `CoppaDirectNotice.tsx` now collects a typed-name digital signature
  (≥2 words) plus parent/guardian and 18+ checkboxes. Submit button
  disabled until all three valid. Persists `coppa_attestation_signed_name`,
  `coppa_attestation_signed_at`, `coppa_direct_notice_acknowledged_at` on
  the same write.
- Privacy § 6 — three-step VPC redline written by the in-house legal
  agent, citing 16 CFR § 312.5(b)(2)(ii) directly and naming the
  typed-name signature as part of the disclosed flow.

**Risk levels surfaced:**
- P0 (mitigated): Code-vs-policy mismatch under FTC Act § 5 — Privacy
  § 6 said "at least 24 hours later" while the new code allows 0
  minutes. **All six lockstep sites moved in the same PR (#33)** to
  prevent the *Flo Health* / *BetterHelp* deception pattern. Migration
  applied to live and edge function v3 deployed BEFORE frontend merged
  to main, so production was never in an inconsistent state visible to
  users (old client gate kept users at 24h until merge; after merge,
  client + server + policy all match at 0 dwell + attestation).
- P1: Founder's ask for in-house-only review (no outside counsel) was
  recorded. Acceptable for v1; flagged for re-validation if institutional
  capital is raised or expansion outside the U.S. occurs.
- P1: Confirm Anthropic DPA has not changed; the data-flow analysis
  assumed Anthropic-as-processor under the documented terms (no training,
  30-day abuse-monitoring max, SCCs, ≤72h breach). DPA execution still
  outstanding.
- P2: Treat typed-name attestation as direct-notice acknowledgement
  (16 CFR § 312.4(c)) rather than as VPC standing alone — operative VPC
  method remains the two email confirmations.

**Code refs:** Commit `9a7ca80` on main.

---

## 2026-05-08 (evening) — FINAL end-to-end review for the May launch

**Reviewer:** AI legal pre-review agent (`.claude/agents/legal.md`). No outside
counsel.

**Scope:** End-to-end pass on `src/pages/PrivacyPage.tsx` (11 §),
`src/pages/TermsPage.tsx` (14 §), `src/pages/FAQPage.tsx`,
`src/pages/SubprocessorsPage.tsx`. Cross-policy consistency vs. code:
`src/lib/vpcGate.ts`, `src/lib/geoBlock.ts`, `src/hooks/useGeoBlock.ts`,
`src/components/CoppaDirectNotice.tsx`,
`supabase/functions/send-vpc-email/index.ts`,
`supabase/functions/_shared/personas.ts`,
`supabase/functions/chat/index.ts`,
`supabase/functions/briefing/index.ts`,
`supabase/functions/weekly-insights/index.ts`,
`supabase/functions/parse-voice-log/index.ts`,
`supabase/functions/detect-milestone/index.ts`,
`supabase/functions/inactive-account-purge/index.ts`,
`supabase/migrations/20260507000000_vpc_email_plus.sql`,
`supabase/migrations/20260507040000_inactive_account_purge.sql`,
`supabase/migrations/20260508010000_vpc_zero_dwell_and_attestation.sql`.

**Trigger:** Final pre-launch sign-off; in-house-only review for v1 (founder
explicitly accepted no outside counsel).

**Risk levels surfaced and resolved (all closed in this commit):**

- **P0 — § 4 AI processing under-discloses data flows + claims an executed
  Anthropic DPA we don't yet have.** Resolved: § 4 rewritten to (a) disclose
  the photo-based milestone detection flow (`detect-milestone/index.ts`) and
  the voice-note transcription flow (`parse-voice-log/index.ts`); (b) replace
  "We have a written Data Processing Addendum" with "We have requested a
  written Data Processing Addendum that we expect to confirm: (a)–(d)…", and
  point to `/subprocessors` for execution status. The full DPA-confirmed
  paragraph will be re-issued the day the executed PDF is in hand. Mirrors
  applied to FAQ "Is my child's data sent to third parties?" answer and to
  the Anthropic entry on `/subprocessors`.
- **P0 — § 11 geo-block calls `api.country.is` without disclosing it.**
  Resolved: § 11 paragraph appended to disclose the lookup explicitly, with a
  link to the SubprocessorsPage entry. New `api.country.is` entry added to
  the `SUBPROCESSORS` array. Long-term P1 follow-up: replace with a
  Cloudflare-backed Supabase edge function reading `cf-ipcountry`, removing
  the fourth party entirely.
- **P1 — § 6 step (ii) overstates what `CoppaDirectNotice.tsx` actually
  captures (no "I have read the policy" checkbox).** Resolved: step (ii)
  reworded — the parent attests parent/guardian status + age, and the policy
  now correctly describes the "after we present a separate direct notice
  with links to this Privacy Policy and our Terms" sequence rather than
  claiming an attestation we don't capture.
- **P1 — FAQ "How do I delete my account?" promised a deletion-confirmation
  email that isn't implemented.** Resolved: sentence dropped. Will be re-added
  when the corresponding Resend send-email edge function is built.
- **P1 — FAQ "third parties" answer didn't mention voice / photo flows.**
  Resolved: rewritten in lockstep with § 4.
- **P1 — § 8 backup-rotation claim ("30-day cycle") not yet verified against
  Supabase project tier.** Resolved: language softened to "no longer than 30
  days." Verifying the actual tier is a P0 follow-up; the soft language is
  defensible regardless of the answer. FAQ deletion answer also softened to
  match.
- **Badge change:** "Draft — pending legal review" amber badge removed from
  PrivacyPage, TermsPage, and SubprocessorsPage. Replaced with a single-line
  "Effective: May 8, 2026 · Last reviewed: May 8, 2026" timestamp. The unused
  `Badge` import was removed from each file. Rationale: the badge was
  enforcement-bait (a future plaintiff in discovery would point at "your own
  policy said draft when you collected my data"). The timestamp documents
  reasonable care under FTC § 5 + state UDAP statutes without continuing to
  broadcast doubt.

**Verified implementations (all match the policy text after this commit):**

- VPC email-plus three-step flow: signup-confirmation email, direct-notice
  modal with typed-name digital signature, separately-actionable second
  email click. No dwell. `complete_vpc_second_confirmation()` RPC and
  `send-vpc-email/index.ts` (v3, ACTIVE) both confirm zero-dwell. Migration
  `20260508010000_vpc_zero_dwell_and_attestation.sql` applied to live.
- Direct-notice modal at Add Child captures and persists
  `coppa_attestation_signed_name`, `coppa_attestation_signed_at`,
  `coppa_direct_notice_acknowledged_at` on the same write.
- Subprocessor list (Supabase, Anthropic, Resend, api.country.is) consistent
  across PrivacyPage § 5, `/subprocessors`, and what edge function code
  actually invokes.
- Inactive-account 24-month purge with 30-day warning grace —
  `inactive-account-purge` edge function + cron schedule verified.
- `delete_user_account()` RPC purges 19 parent_id-referencing tables, two
  Storage buckets (`feedback-screenshots`, `milestone-photos`), `profiles`,
  and `auth.users`. **Storage-deletion end-to-end test still pending in
  dev** (see follow-ups below).

**Follow-ups within 7 days (P0, founder-driven):**

1. **Anthropic DPA execution.** Once the executed PDF is in hand, verify it
   confirms (a)–(d) in PrivacyPage § 4; re-issue the section with the
   stronger "we have a written DPA" framing and the date executed.
2. **`delete_user_account()` Storage-deletion e2e test in dev.** Confirm
   `feedback-screenshots/{uid}/*` and `milestone-photos/{uid}/*` are actually
   gone after the RPC. If Storage deletion silently fails on the project's
   tier, soften PrivacyPage § 8 language about "Files in object storage are
   deleted within 30 days" or fix the Storage admin path.
3. **Verify Supabase backup retention** against the actual project plan via
   Supabase dashboard or MCP. If actual retention < 30 days, the "no longer
   than 30 days" soft language already covers us; if longer, consider
   tightening it back.

**Follow-ups (P1 / nice-to-have):**

- Replace `api.country.is` with a Cloudflare-backed edge function reading
  `cf-ipcountry` to remove the fourth party.
- Build the post-deletion confirmation-email Resend send so the FAQ answer
  can re-add the line.
- Build automated 10-day acknowledgement on `rights_requests` insert so § 7
  SLA is met deterministically.
- Add `security@graceflare.com` inbox or alias to `support@`.

**Risk posture (in-house-only review accepted by founder):**
The founder has explicitly elected in-house-only legal review for the May
2026 v1 U.S. launch. Outside-counsel review will be commissioned before any
of:
- Institutional fund-raise (Series A or earlier priced round) — investors
  will diligence the privacy/terms text.
- EU/UK launch — geo-block off, Art. 27 representative appointment, DPIA for
  children's data + AI, cookie/consent banner, EU-qualified counsel.
- Pediatrician integration / EHR connectivity — HIPAA Business Associate
  status comes onto the table, BAA template needed, outside health-privacy
  counsel non-optional.
- A material breach or FTC HBNR-triggering incident — outside counsel
  immediately. The founder is encouraged to pre-engage breach counsel now
  (a $0 retainer is fine) so a phone number is on file before 2 a.m.

**Code refs:** This commit (TBD on PR #34).

---

## 2026-05-08 — Anthropic DPA accepted; PrivacyPage § 4 + SubprocessorsPage updated (P0 #1 resolved)

**Reviewer:** in-house (founder + Claude legal subagent).
**Trigger:** founder accepted Anthropic's published Data Processing Addendum
("DPA") template (template effective date Feb 24, 2025; acceptance date May 8,
2026). Executed PDF stored outside the repo (1Password / Google Drive). This
closes the **P0 #1 — Anthropic DPA execution** follow-up that opened with the
May 8 badge-flip commit.

**Method.** Read the full 20-page DPA text. Audited section-by-section against
the four points the previous PrivacyPage § 4 draft promised the executed DPA
would confirm: (a) no-training, (b) ≤ 30-day abuse-monitoring, (c) SCCs
2021/914, (d) breach ≤ 72h. Cross-checked against the rest of the DPA
(deletion windows, audit rights, subprocessor cascade, Schedule 2 security
controls). Then redlined PrivacyPage § 4 and the Anthropic row on
SubprocessorsPage.

### Audit results vs. Privacy § 4 promises

| Promise in prior § 4 (May 8 draft) | DPA §§ that bear on it | Verdict |
|---|---|---|
| (a) Not used to train, fine-tune, or improve general-purpose models | § B.2 (process only on documented instructions) + Schedule 1 § B.5 (permitted purposes: provide Services, security/integrity, debugging — training **not** listed, so excluded by the purpose-limitation principle) | **Implicit, not explicit.** The DPA does not contain a "Anthropic will not train on Customer Data" sentence. The explicit no-training commitment lives in Anthropic's Commercial Terms of Service + published Usage Policy. § 4 was rewritten to cite *both* the DPA's purpose-limitation section *and* the Commercial Terms / Usage Policy as the source of the no-training commitment. Net legal effect for our customers is unchanged; the citation is now honest about which document carries which clause. |
| (b) Inputs/outputs retained ≤ 30 days for abuse-monitoring, then deleted | § H.1 (deletion within 30 days of termination) + § H.1.b carve-out: retention permitted "to combat harmful use of the Services" — **with no time cap in the DPA itself** | **Gap.** The DPA does not state a 30-day abuse-monitoring cap. The 30-day window is published on Anthropic's Trust Center / Usage Policy but is not incorporated into this DPA, which means Anthropic could in principle revise the Usage Policy and lengthen abuse-monitoring retention without touching our contract. **Action: § 4 was softened from a specific "30 days" number to "a limited period … per Anthropic's then-current Usage Policy, after which they are deleted."** This gives up the marketing pop of a specific number in exchange for not making a contractual claim that the contract does not back. SubprocessorsPage data-categories row was matched. If Anthropic publishes the 30-day cap in a side letter or future DPA revision, § 4 can be retightened. |
| (c) SCCs Decision 2021/914 + UK IDTA where applicable | § A.8 names "Implementing Decision (EU) 2021/914 of 4 June 2021" verbatim. § I + Schedule 3 incorporate **Module Two (controller→processor) and Module Three (processor→processor)**. Schedule 3 § B incorporates the UK Approved Addendum (S119A(1) Data Protection Act 2018, version B.1.0). Schedule 3 § C adds a Swiss FDPIC addendum. Governing law for the SCCs themselves: Republic of Ireland (Clause 17, Option 1) | **✅ Confirmed and over-delivered.** Both Module Two and Module Three are incorporated (we only strictly need Module Two as a controller transferring to a processor). UK and Swiss addenda are also pre-wired even though we currently geo-block EEA / UK. § 4 was updated to name Module Two + Module Three + UK + Swiss explicitly so that if the geo-block is ever lifted, the policy text already matches the contract. |
| (d) Breach notification ≤ 72h | § G.1: "without undue delay, but in any event within **48 hours**, after becoming aware of any Security Breach" | **✅ Better than required.** DPA commits to 48h, beating the 72h GDPR Art. 33 target we were asking for. § 4 was updated to claim 48h with a brief note that this beats GDPR. Privacy § 6 (our own breach-notification posture, separate from Anthropic's notice to us) was not changed — we still pledge 72h to supervisory authorities and 60 days to users under FTC HBNR. |

### Other DPA terms that don't change § 4 but are worth logging

- **Deletion / return on termination** (§ H.1): within 30 days of termination,
  Anthropic returns or deletes Customer Data. Aligns with PrivacyPage § 8's
  deletion windows. Carve-outs in § H.1.b (legal hold, dispute resolution,
  abuse combat) are standard and accepted.
- **Subprocessor change notice** (§ C.3): Anthropic gives reasonable notice
  before adding a new subprocessor; Customer has **15 days to object**, after
  which the subprocessor is deemed accepted. SubprocessorsPage doesn't
  surface the 15-day window; this is a P2 — we're a downstream consumer of
  Anthropic's subprocessor list, not a publisher of it, so the 30-day notice
  we promise our own users on Privacy § 5 is independent.
- **Audit rights** (§ F): annual SOC 2 on demand from trust.anthropic.com;
  customer-funded audits with mutually agreed scope and a 12-month
  cool-down. Adequate for our v1 posture; we are not auditing Anthropic
  ourselves.
- **Schedule 2 security controls.** AES-256 at rest, TLS 1.2+ in transit,
  MFA + SSO + RBAC, annual third-party pen test, EDR on endpoints, SIEM /
  SOAR. Consistent with the security claims in PrivacyPage § 6; nothing in
  Schedule 2 contradicts what we already tell users.
- **Confidentiality of personnel** (§ B.7), **DPIA assistance** (§ B.6),
  **DSR forwarding** (§ D.1) — all standard GDPR-Art.-28-shaped processor
  obligations. Accepted as-is.
- **Effective date semantics.** The DPA template is dated Feb 24, 2025; our
  acceptance date is May 8, 2026. Privacy § 4 cites the acceptance date so
  there's no ambiguity in a discovery scenario about *when* we became
  contractually covered.

### Files changed in this pass

- `src/pages/PrivacyPage.tsx` § 4 — full redline. "we have requested a DPA we
  expect to confirm…" → "we have a written Data Processing Addendum in place
  with Anthropic, accepted on May 8, 2026, that confirms…" 30-day
  abuse-monitoring → "limited period … per Anthropic's then-current Usage
  Policy." 72h breach → 48h with a parenthetical that this beats GDPR. SCCs
  language updated to name Module Two + Module Three + UK + Swiss.
- `src/pages/SubprocessorsPage.tsx` Anthropic row — `transferMechanism`
  rewritten from "Data Processing Addendum requested; execution pending" →
  "Direct U.S.-based processing under a Data Processing Addendum accepted
  May 8, 2026. SCCs Module Two and Module Three (Decision 2021/914) plus UK
  and Swiss addenda are incorporated for any future cross-border
  transfer…". `dataCategories` retention sentence softened to match § 4's
  "limited period" phrasing.
- `CLAUDE.md` — Legal Review section: P0 #1 marked **✅ DONE 2026-05-08**;
  the "DPA still pending" qualifier in the locked-decisions block was
  rewritten to summarize the audit findings; the P0 follow-up bullet
  retained as a strikethrough so the audit trail is preserved.
- `docs/legal-review-log.md` — this entry.

### What did **not** change

- PrivacyPage § 6 ("Security and breach notification") — our promises to our
  own users about breach notification are unchanged. The DPA's 48h commitment
  is between Anthropic and Grace Flare; users don't need to know it.
- PrivacyPage § 8 (retention windows) — unchanged.
- TermsPage — unchanged. The DPA is a Privacy-side document.
- The "Effective: May 8, 2026 · Last reviewed: May 8, 2026" timestamps on
  PrivacyPage / TermsPage / SubprocessorsPage — same date as the prior
  badge-flip commit, so no bump needed today.

### Risk summary

- **Net residual risk: low.** We over-promised (b) by a small margin in the
  May 8 draft (specific 30-day number we couldn't cite). § 4 has been
  softened to match what the documents actually say. Everything else
  matches or exceeds what the prior § 4 draft promised.
- **What a future plaintiff or FTC investigator could still pin on us:**
  the no-training claim relies on Anthropic's Commercial Terms / Usage
  Policy rather than the DPA itself. If Anthropic ever changed the Usage
  Policy and started training on Customer Data, our § 4 promise would
  silently break. Mitigation: subscribe a calendar alert to Anthropic's
  Usage Policy / Trust Center pages and re-audit § 4 if those documents
  change. Tracked as a P2 follow-up.
- **What an outside-counsel review would likely flag:** asking Anthropic
  for a side-letter that incorporates the 30-day abuse-monitoring cap into
  the contract itself (not just the public Usage Policy). Worth doing the
  next time we have leverage (Series A, enterprise deal, or material spend
  threshold). Tracked as a P2.

### Follow-ups added by this pass

- **P2.** Calendar alert: re-check Anthropic Usage Policy + Commercial
  Terms quarterly; re-audit § 4 if the no-training or abuse-monitoring
  language changes.
- **P2.** Side-letter request: ask Anthropic to incorporate the 30-day
  abuse-monitoring window into a contractual document. Defer until next
  natural negotiation moment.
- **P3.** Surface Anthropic's 15-day subprocessor-objection window on
  `/subprocessors` for transparency. Not legally required for our
  downstream users.

**Code refs:** branch `claude/in-house-legal-signoff` — see PR for diff.

---

## 2026-05-09 — Two production bugs in the deletion code path, fixed

**Reviewer:** in-house (founder + Claude). **Surfaced during smoke-test of the
inactive-account auto-purge cron and the user-initiated delete-account RPC
against the live project (ieuznbvvwdvhtirzwkly).**

### What broke

The May-7 deletion migrations (`20260507010000_audit_delete_user_account.sql`,
`20260507040000_inactive_account_purge.sql`) shipped with two latent bugs that
neither the in-house legal review nor the type-checker caught:

1. **`supplement_logs` does not exist.** Both `_purge_user_data()` and
   `delete_user_account()` had `DELETE FROM public.supplement_logs WHERE
   parent_id = _uid`. The live schema has `public.supplements` (which the
   helper also deletes from) but no companion logs table. The first time the
   helper actually runs, Postgres aborts the whole transaction with
   `relation "public.supplement_logs" does not exist`, so the entire deletion
   fails — leaving the user partially intact (or, in transactional contexts,
   completely intact because the failure rolls back). **This means the
   inactive-account auto-purge cron and every user-initiated delete have been
   silently failing in production since May 7.**
2. **Direct `DELETE FROM storage.objects` is blocked.** The hosted Supabase
   project has a `storage.protect_delete()` trigger that raises
   `42501: Direct deletion from storage tables is not allowed. Use the
   Storage API instead.` even from SECURITY DEFINER PL/pgSQL. Both functions
   had a storage-cleanup block at the end. **This means Privacy § 8's "Files
   in object storage are deleted within 30 days" promise was being silently
   broken — even after the supplement_logs bug is fixed, the helper would
   still fail at the storage step.**

In addition, code review during the fix surfaced two child_id-referencing
tables (`parent_financial_checklist`, `pediatrician_exports`) whose FK to
`children(id)` is `ON DELETE NO ACTION` rather than `CASCADE`. These would
silently FK-violate `DELETE FROM children` for any user who had rows in
either table — adding a third runtime bug to the same code path.

### How we caught it

While doing a manual smoke-test deletion of a test account
(`matthew.alksninis@gmail.com` / uid `c6fe6765-…`) via Supabase MCP, the
`purge_inactive_account()` call raised the supplement_logs error.
Manually expanding the function body and re-running, the storage block
raised the protect_delete error. Manual cleanup completed via a single DO
block (less storage); zero objects were affected because that test user
had no Storage uploads.

### Architecture fix

Migration `20260509000000_fix_purge_helper_remove_supplement_logs_and_storage.sql`:

- `_purge_user_data()` rewritten DB-only:
  - Removes the bogus `supplement_logs` line.
  - Adds explicit deletes for `parent_financial_checklist` (by child_id) and
    `pediatrician_exports` (by child_id) before `DELETE FROM children`.
  - Adds explicit deletes for `subscriptions` and `rights_requests`
    (user_id-referencing tables that the original helper didn't list).
  - Removes the storage cleanup block — that responsibility moves to the
    edge functions.
- `delete_user_account()` simplified to a thin wrapper: assert
  `auth.uid() IS NOT NULL`, then `PERFORM public._purge_user_data(auth.uid())`.

Storage cleanup moved to edge functions so it goes through the supported
Storage admin API (HTTP path, not table DELETE):

- **New** `supabase/functions/delete-account/index.ts` (v1, ACTIVE,
  `verify_jwt=true`): user-initiated path. Verifies caller via JWT, lists +
  removes `feedback-screenshots/{uid}/*` and `milestone-photos/{uid}/*` via
  `supabase.storage.from(bucket).remove([...])`, then calls the
  `delete_user_account` RPC under the same user-scoped client so the RPC's
  `auth.uid()` reads the right uid. Returns per-bucket deletion counts.
- **Updated** `supabase/functions/inactive-account-purge/index.ts` (v3,
  ACTIVE, `verify_jwt=false` because pg_cron invokes it): same `purgeUserStorage`
  helper, called for each `purge_inactive_account` candidate before the RPC
  fires.
- **Client** `src/pages/dashboard/ProfilePage.tsx::handleDeleteAccount`
  switched from `supabase.rpc("delete_user_account")` to
  `supabase.functions.invoke("delete-account")`.
- **CI** `.github/workflows/deploy-functions.yml` extended to deploy both
  `inactive-account-purge` and `delete-account` so future updates to either
  go out automatically on push to main. (Both were also deployed manually via
  Supabase MCP in this pass so live is fixed *now*, not next push.)

### Risk summary

- **Net residual risk: low.** Live is correct as of this commit. Privacy § 8
  no longer has a silent-failure gap.
- **What we still owe ourselves:** an automated end-to-end test that
  actually creates a test user with seeded rows in every parent_id /
  child_id / user_id table plus a Storage upload, then exercises both
  deletion paths and asserts zero remaining rows / objects. Tracked as a
  P1 — without it, the next time someone adds a new records table they may
  forget to add the parent_id delete here, and we'll only find out the next
  time the cron actually runs.

### Follow-ups added by this pass

- **P1.** End-to-end deletion test (described above).
- **P2.** Periodic schema reconciliation: a CI job that compares the tables
  referenced inside `_purge_user_data()` against the actual list of tables
  with parent_id / user_id / owner_id columns. Fail the build if the helper
  is missing one. Cheap insurance against future drift.
- **P3.** Surface the deletion completion email (Privacy § 8 promise to
  "email confirmation when complete") — currently neither path sends it.

**Code refs:** branch `claude/fix-purge-helper-storage`.

---

## 2026-05-20 — Sleep-plan builder evidence base

**Scope:** `src/lib/sleepPlan.ts`, `src/components/SleepPlanDialog.tsx`,
`src/components/SleepTriageCard.tsx`, `src/lib/sleepTriage.ts`. New "Build
a sleep plan" surface reachable from the SleepTriageCard when the parent
selects `schedule_confusion`. The dialog renders age-bracket-targeted
clinical guidance (total sleep target, nap count + next transition, wake
windows, bedtime range, bedtime routine, Safe Sleep ABCs under 12 months,
sleep-training-readiness note under 4 months), personalized against the
last 14 days of `sleep_logs` rows (median bedtime / wake / total).

**Trigger:** Product extension of the Sleep Triage card. No change to
Privacy, Terms, FAQ text, COPPA flows, retention, deletion, subprocessor
list, or geo-block.

**Why this entry exists:** the dialog cites peer-reviewed pediatric-sleep
literature in-product. The FTC has historically taken interest in
health-adjacent claims, so the source posture is documented here even
though the surface itself isn't a "consent" surface.

**Evidence base (cited verbatim alongside each clinical number):**

- **Total-sleep targets (24h)** — *Recommended Amount of Sleep for
  Pediatric Populations: AASM Consensus Statement*, Paruthi S et al.,
  J Clin Sleep Med 2016;12(6):785-786
  (https://pubmed.ncbi.nlm.nih.gov/27250809/). AASM declined to issue
  a recommendation for infants under 4 months, so the 0-3 mo range
  (14-17h) comes from *NSF sleep time duration recommendations*,
  Hirshkowitz M et al., Sleep Health 2015;1(1):40-43, also peer-reviewed
  expert consensus.
- **Safe Sleep ABCs (rendered only when ageMonths < 12)** — *Sleep-Related
  Infant Deaths: Updated 2022 Recommendations for Reducing Infant Deaths
  in the Sleep Environment*, Moon RY et al., Pediatrics 2022;150(1):
  e2022057990 (https://publications.aap.org/pediatrics/article/150/1/
  e2022057990/). AAP Policy Statement, current as of May 2026 to our
  knowledge. Includes: supine for every sleep first year, firm flat
  surface meeting CPSC standards (incline ≤10°), no bed-sharing, no
  soft objects/bumpers/pillows/blankets, no weighted swaddles or sleep
  sacks, room-share 6-12 mo, stop swaddling at first sign of rolling,
  pacifier at sleep onset is protective, no home cardiorespiratory
  monitors for SIDS prevention.
- **Wake windows** — *A Clinical Guide to Pediatric Sleep* (3rd ed.),
  Mindell JA, Owens JA, Wolters Kluwer 2015. Standard pediatric-sleep
  clinical reference. Explicitly flagged in-product with the footnote
  "Approximate guidance from clinical practice (Mindell & Owens 2015) —
  not RCT-validated" so parents aren't shown clinical-practice numbers
  as randomized-trial evidence.
- **Bedtime routine guidance** — *A nightly bedtime routine: impact on
  sleep in young children*, Mindell JA et al., Sleep 2009;32(5):599-606
  (https://pmc.ncbi.nlm.nih.gov/articles/PMC2675894/), n=405 RCT; and
  *Bedtime Routines for Young Children: A Dose-Dependent Association
  with Sleep Outcomes*, Mindell JA et al., Sleep 2015;38(5):717-722
  (https://pubmed.ncbi.nlm.nih.gov/25325483/), n=10,085 cross-sectional
  dose-response. Recommendation rendered in product: 3+ activities,
  20+ minutes, 5+ nights/week.
- **Behavioral sleep-intervention safety follow-up** — *Five-Year
  Follow-up of Harms and Benefits of Behavioral Infant Sleep
  Intervention*, Price AMH et al., Pediatrics 2012;130(4):643-651
  (https://publications.aap.org/pediatrics/article/130/4/643/). Cited
  in the dialog's sources list as the long-term safety reference for
  behavioral sleep training; the sleep-training method picker itself
  is out of scope for this PR. Sleep-training-readiness note ("not
  appropriate before ~4-6 months") cites Mindell & Owens 2015 + AAP
  guidance and only renders when ageMonths < 4.
- **Bedtime-range defaults** — Mindell & Owens 2015 clinical defaults;
  AAP recommends a consistent age-appropriate bedtime (no specific clock
  range mandated). 0-3 mo is rendered with `bedtimeRange.label = "No
  fixed bedtime — circadian rhythm consolidates around 10-12 weeks"`
  rather than a clock-time, consistent with developmental science.

**Disclaimer posture:** no new in-product disclaimer added. The clinical
guidance is presented under the existing "Service Is Not Medical Advice"
language in `TermsPage.tsx` § 4 (Terms of Service), which already states
that Grace Flare provides educational information, not medical advice,
and that parents should consult a pediatrician for medical concerns. The
dialog also avoids prescriptive framings ("experts recommend…",
"you should…") in favor of a parent-led framing ("Build a structured
plan for your baby") consistent with the brand voice guidelines in
CLAUDE.md.

**Personalization & data:** the dialog reads the last 14 days of
`sleep_logs` rows for the active child (already loaded by
`useSleepCoach`), computes median bedtime, median wake time, and mean
daily total — never sends data off-device for this calculation. The
"Save to my plan" action writes a single `child_memories` row with
`category = 'routine'`, `source_function = 'sleep-triage'` (allowlist
already widened by migration `20260519010000_*`), `created_by =
auth.uid()` (RLS-enforced), `content` truncated to fit the 3-500 char
CHECK constraint. No PHI is logged to any edge function during plan
generation.

**Risk levels surfaced:**
- P0: none.
- P1: none. Adjustment-tip language ("Try shifting bedtime 15 min
  earlier") is suggestive, not prescriptive, and gated on ≥3 night-sleep
  rows in the last 14 days so it doesn't fire on thin data.
- P2: when the sleep-method picker (`profiles.sleep_method`) ships, the
  triage and plan surfaces will need a second pre-review pass to confirm
  the method-flavored copy stays inside the same evidence base and
  doesn't drift into prescriptive territory.

**Outstanding:** none for this surface. If/when the dialog adds a
medication, supplement, or specific clinical-intervention recommendation
(e.g. melatonin), it must come back through this log for a fresh review.

**Code refs:** working branch `claude/investigate-sleep-coach-PcWKN`.

---

## 2026-05-24 — Scheduled-visit reminder emails (new email type)

**Scope:** New table `public.scheduled_visits` (forward-looking pediatric-
appointment calendar) and new edge function `send-visit-reminder-email`. The
function sends an opt-in transactional email to the row's `parent_id` 7 days
and 1 day before an upcoming visit. Default off; toggle lives next to each
visit in the new `UpcomingVisitsSection` UI (frontend work — separate
delegation).

**Trigger:** Doctor-visit-tracking feature (`tasks` plan
`the-user-typically-knows-whimsical-donut.md`). Parents wanted a way to seed
their first-year visit schedule and get proactive reminders.

**Processing purpose:** Transactional service-of-the-product email reminding
the account holder of an event they themselves entered into Grace Flare. No
marketing content, no third-party sharing beyond the existing Resend
subprocessor (already listed at `/subprocessors` and in Privacy § 4).
Recipient is always the row's parent (no partner-routed email in v1).
Personal data in the email body is limited to: child name (first name only
in copy), scheduled date/time, visit type, doctor name (if entered),
location (if entered). No health observations or log data.

**Subprocessor impact:** None new. Resend is already disclosed; this is a new
template under the existing data-processing relationship.

**COPPA posture:** The visit row's child is already gated by the existing
VPC email-plus + direct-notice flow at child creation, so no incremental
parental-consent step is required to schedule a reminder. The opt-in toggle
defaults to OFF per data-minimization principles — the email channel is
strictly user-elected per visit.

**Retention:** `scheduled_visits` rows live alongside the rest of the user's
records and are purged by the same `_purge_user_data()` helper (cascade via
`parent_id ON DELETE CASCADE` from `auth.users`). Inactive-account auto-
purge at 24 months (Privacy § 8) covers them. Resend message logs are
governed by Resend's own retention policy, disclosed at `/subprocessors`.

**Risk levels surfaced:**
- P0: none. The new email type fits squarely inside the transactional /
  service-of-the-product carve-out under CAN-SPAM and within the scope of
  Privacy § 4's existing Resend disclosure. No policy text changes required.
- P1: none. Footer includes a single-row "switch them off in Records" line
  so the off-ramp is one click away (matches the spirit of CAN-SPAM
  unsubscribe even though transactional mail is exempt).
- P2: when the per-user timezone column lands, swap the hardcoded
  `America/New_York` formatter in `send-visit-reminder-email` for the user's
  TZ and add the abbreviation to the subject line for non-ET users.

**Outstanding:** None blocking. The function is not deployed yet (feature
branch); deploy + production smoke-test happens after PR merge.

**Code refs:** migration `supabase/migrations/20260524000000_scheduled_visits.sql`,
edge function `supabase/functions/send-visit-reminder-email/index.ts`,
extension to `supabase/functions/check-notifications/index.ts`.

---

## 2026-05-28 — "Connect to Claude" remote MCP integration (new child-data egress)

**Scope:** Consent screen `src/pages/McpConsentPage.tsx`, Privacy §§ 4–5
(`src/pages/PrivacyPage.tsx`), `src/pages/SubprocessorsPage.tsx` (Anthropic
entry extended, not duplicated). Backend egress path: edge function
`supabase/functions/mcp/index.ts` + migration
`supabase/migrations/20260528100000_mcp_oauth.sql`. New disclosure blocks are
tagged `{/* LEGAL: MCP Stage 2 */}` / `{/* LEGAL: reviewed copy */}`.

**Trigger:** New optional feature — a parent connects **their own** Claude
(Claude.ai / Claude Desktop) to Grace Flare over an OAuth 2.1 remote MCP
server and grants it **read-only** access to their child's tracked data.
First child-data egress path to a customer-controlled external AI client.

**Processing purpose:** Parent-directed disclosure of child logs to the
parent's own Claude product. Read-only scope, matching the live MCP server
tool surface (`CHILD_DATA_TOOLS`): profile, sleep, feeds, diapers, growth,
milestones, illnesses, vaccinations, allergens (+ a derived weekly summary).

**Subprocessor impact:** No new subprocessor. Anthropic is already disclosed;
its `/subprocessors` entry was **extended** (same legal entity, same DPA on
the Grace-Flare→Anthropic transport leg) to note that data delivered into the
parent's own Claude is additionally governed by that parent's separate
Anthropic agreement. 30-day subprocessor-change notice **not** triggered (no
add/replace).

**COPPA analysis:** The disclosure is parent-initiated to a parent-controlled
tool, so it does not constitute a third-party "disclosure" requiring fresh
verifiable parental consent under 16 CFR § 312.5(b); the existing email-plus
VPC + direct-notice cover collection. Residual: data leaves Grace Flare's
deletion/retention reach once read into the parent's Claude — now disclosed to
the parent on the consent screen and in Privacy § 4 (FTC Act § 5).

**Risk levels surfaced (legal agent pass):**
- P0: none.
- P1 (a) Consent screen was silent on loss-of-control/deletion. **Resolved** —
  added the "once your child's data is in your own Claude, Grace Flare can no
  longer control or delete it … deleting in Grace Flare won't remove copies
  already read into Claude" sentence (`McpConsentPage.tsx`).
- P1 (b) Privacy § 4 had a "dual-master" contradiction (same data governed by
  both our DPA and the user's Anthropic agreement). **Resolved** — re-scoped
  per leg: our DPA covers the transmission; once in the user's Claude, their
  Anthropic agreement governs, outside our control.
- P1 (c) Consent category list must equal the live MCP read scope (else a § 5
  misrepresentation). **Resolved** — added "Profile" to the list so it matches
  `CHILD_DATA_TOOLS`; added an in-code comment tying the list to the server
  scope. (A shared constant across consent/subprocessors/server is a P2
  follow-up.)
- P2: softened the absolute "can never add/change/delete anything" to scope the
  promise to the connection; minor § 5 wording. **Applied.**

**Security note (QA):** the consent route is directly reachable, so the Deny
button now guards against an open-redirect — it only bounces to the client's
`redirect_uri` if it parses as `https:` (or `http://localhost`), otherwise it
shows an in-page "Connection cancelled" state. Revocation at Settings →
Connect to Claude maps to a real token kill: `revoke_my_mcp_connection` stamps
`revoked_at`, and the `/mcp` endpoint rejects revoked/expired tokens.

**Outstanding:**
- Confirm `delete_user_account()` deletion copy does not over-promise: data
  already read into a parent's Claude is outside our reach (true today; the
  consent + Privacy § 4 language now says so). No code change required.
- Shared category constant across consent page / SubprocessorsPage / MCP
  server scope (P2 hygiene).
- Outside-counsel items if/when commissioned: (1) is parent-directed MCP
  disclosure correctly outside § 312.5 fresh-VPC, or does the grant itself
  need a VPC-grade step; (2) residual controller/§5 liability after data lands
  in the parent's Claude; (3) enforceability of the "same DPA / separate
  relationship" dual-basis framing. Re-validate before any EEA/UK launch
  (currently geo-blocked).

**Code refs:** policy text + consent UI at commit `e99f067` (redlines applied
in the follow-up commit on branch `claude/mcp-child-data-queries-2bjf9`);
backend egress at commit `4516e75`.

---

## 2026-05-30 — MCP follow-ups: Flare+ gate + shared categories (disclosure expansion)

**Scope:** `supabase/functions/mcp/index.ts` (`handleApprove`),
`src/components/ConnectClaudeSettings.tsx`, `src/pages/McpConsentPage.tsx`,
`src/pages/SubprocessorsPage.tsx`, new `src/lib/mcpReadCategories.ts` (single
source of truth for category labels surfaced to users).

**Trigger:** P2 hygiene flagged in the 2026-05-28 entry — the consent screen
list, the SubprocessorsPage Anthropic-entry list, and the live MCP server
scope (`CHILD_DATA_TOOLS`) had to be kept in sync manually. Now driven by one
typed constant + a regression test that asserts every category maps to a real
`CHILD_DATA_TOOLS` name and every canonical tool is covered.

**Disclosure delta worth noting:** the SubprocessorsPage Anthropic
`dataCategories` line previously enumerated 8 buckets ("sleep, feeds,
diapers, growth, milestones, illnesses, vaccinations, allergens"). The new
constant adds **two more** that were always in the live MCP scope but had
been omitted from the user-facing list: **profile** (name, gender, DOB,
age-in-days, birth/discharge weight, next appointment, photo URL — exposed by
`get_child_profile` + `list_accessible_children`) and **summary** (the
aggregated weekly rollup from `get_summary`). This is an **expansion of
disclosure** (more truthful, no behavioral change), aligning the stated scope
with the actual server scope. Risk classification: **P0 fix of a pre-existing
under-disclosure**, shipped same-day — the previous list under-disclosed two
categories that were in fact transmitted.

**Other change in scope:** Flare+ gate on `/oauth/approve` (returns 403
`access_denied` with an upgrade pointer for non-premium users). Existing
access tokens keep working — only new grants are blocked. This is a
commercial tier decision, not a privacy / disclosure change; no policy text
updates required.

**Risk levels surfaced:**
- P0 (legal): prior under-disclosure of `profile` and `summary` categories.
  Resolved by driving the user-facing list from the same constant as the
  consent UI, then mirroring labels in the SubprocessorsPage copy.
- P1: none.
- P2: the shared constant is mirrored from `CHILD_DATA_TOOLS` (different
  runtime — Deno edge function vs. React) rather than imported. A regression
  test (`src/test/mcpReadCategories.test.ts`) catches drift; treat that test
  as the binding contract.

**Code refs:** branch `claude/mcp-stage2-followups`, commit `a8299e5`.

**Outstanding:** none new. Outside-counsel items from the 2026-05-28 entry
remain open (parent-directed MCP disclosure vs. § 312.5 fresh-VPC; residual
controller liability after data lands in the parent's Claude; "same DPA /
separate relationship" enforceability).

---

## 2026-06-04 — SleepPlanDialog predicted-bedtime + "How we'll help" copy

**Scope:** Redesigned the sleep-plan dialog so bedtime is shown as a computed
*prediction* (derived from wake time + nap schedule + age-band wake windows)
rather than a parent-typed value, and added a "How we'll help" section
describing coaching reminders/insights. The new personalized, computed,
health-adjacent output prompted this review (in-house `legal` agent pass).

**Findings / resolutions:**
- Predicted bedtime is framed as a non-prescriptive forecast ("Likely bedtime
  ~7:15 PM", "This shifts as the day goes"), never an instruction — acceptable
  [LOW].
- "healthy range" → "typical range" softened to avoid a normative clinical
  claim [LOW, fixed].
- Coaching bullets ("~15 min before each nap we'll nudge you", "wake window
  runs long → gentle heads-up", weekly trends, 15-min bedtime-drift shifts)
  are FTC §5 product-behavior promises. **Verified the jobs actually fire** in
  `supabase/functions/check-notifications/index.ts` (`sleep_plan_winddown`,
  `sleep_window_15min`, `sleep_window_exceeded`, off-plan/`bedtime_drift`). No
  "never overnight"/quiet-hours promise present (that feature doesn't exist) —
  confirmed absent [LOW].
- No outcome guarantees ("will sleep through the night" etc.) present.
- Safe-sleep ABCs unchanged: still under-12mo gated, AAP (Moon et al. 2022)
  wording verbatim with inline source [LOW].
- **Decision:** added one unobtrusive in-product "general wellness information,
  not medical advice — check with your pediatrician" line in the dialog, since
  the output is now personalized + computed. Narrow, conscious augmentation of
  the ToS-umbrella posture for this surface; posture otherwise unchanged
  (US-only v1, no outside counsel).

**Code refs:** branch `claude/prevent-page-shift-K3WnY`; files
`src/components/SleepPlanDialog.tsx`, `src/lib/sleepPlan.ts`.

**Outstanding (outside-counsel):** whether a computed, child-specific predicted
bedtime requires a stronger in-product "not medical advice" disclaimer than the
ToS umbrella for US consumer-wellness v1.

---

## 2026-06-06 — "Speech Class" Flare+ feature (new Anthropic AI report type)

**What shipped:** A Flare+-gated "Speech Class" on the Milestones page (child ≥ 9
months): a guided weekly speech-practice plan generated by the `slp` persona via
the new `generate-speech-class` edge function, persisted in the new
`speech_practice_plans` table. Plus a free-tier `MilestonesPremiumCard` that
shows what Flare+ adds to milestones. In-house pre-review only (US v1 posture
unchanged).

**Data egress:** New AI report type sending a new data category to Anthropic —
child first name, age (and corrected age if premature), and up to 30 recent
entries from the Word & Sound Journal (`speech_journal`). Same processor, same
DPA (accepted 2026-05-08) — no DPA change. Premium enforced server-side
(`generate-speech-class` re-checks `subscriptions.tier/status`), not UI-only.

**Findings / resolutions:**
- **[HIGH → fixed] PrivacyPage § 4 disclosure gap.** § 4 uses an enumerated,
  feature-by-feature description of what goes to Anthropic; Speech Class is a new
  feature + new data category (the journal word-list) not named there. Omitting a
  live AI data flow from an enumerated list is the deceptive-by-omission pattern
  (FTC §5). **Resolved:** added Speech Class to the § 4 feature list and added the
  per-feature data sentence ("first name, age (and corrected age if premature),
  and up to 30 of the most recent words or sounds you have logged"). No § 5 /
  `/subprocessors` change (no new subprocessor; no Stripe in this branch).
- **[MED → fixed] Prompt anti-delay hardening.** The `past_window` verdict is a
  soft delay-implication and the UI disclaimer didn't travel with the payload.
  **Resolved:** added two rules to `PLAN_INSTRUCTION` (never state/imply the child
  is delayed/behind/at-risk or that earlier use would have changed an outcome;
  "past_window" = "past the typical age range", neutral check-in only) and a
  required `disclaimer` field baked into the returned JSON so it survives any
  future export/share/MCP read-out reuse.
- **[LOW] Disclaimer placement.** Reuses the exact app-standard SLP string at the
  card foot; added a short "Not a diagnosis — see a speech-language pathologist
  for assessment." line adjacent to the age-check verdict badge.
- **[LOW] Bright-line #4 (never paywall red-flags / EI referral) — confirmed.**
  Speech Class is additive (practice activities only). The free `slp` chat and the
  free milestone-flag / EI surfacing (`SpeechInsightsPanel`, `MilestoneFlags`) are
  untouched, so red-flag / EI parity holds on the free tier.
- **[LOW] Marketing copy** (`MilestonesPremiumCard`, `UpgradeSheet` speech-class
  entry): activity/practice framing only — no "catches delays", no countdown, no
  outcome guarantee. Clears monetization bright lines #3 and #5.

**Code refs:** branch `claude/milestone-premium-enhancements-9BnGt`; files
`supabase/functions/generate-speech-class/index.ts`,
`supabase/migrations/20260606000000_speech_practice_plans.sql`,
`src/components/SpeechClass.tsx`, `src/components/MilestonesPremiumCard.tsx`,
`src/hooks/useSpeechClass.tsx`, `src/pages/PrivacyPage.tsx` (§ 4).

**Outstanding (outside-counsel):** (a) whether surfacing a model-generated "past
the typical window" verdict inside a *paid* feature carries FTC §5 / state-AG
exposure a free equivalent would not; (b) whether § 4 should be rewritten with a
catch-all AI-features category to reduce per-feature disclosure-maintenance risk.
Both deferred to the pre-fundraise / pre-EU outside-counsel pass per the standing
US-v1 posture.

---

## 2026-06-06 — Apple Watch companion (groundwork): on-device cry audio + log writes

**Scope:** First groundwork increment for a native watchOS companion app
(single SwiftUI target, `com.graceflare.app.watchkitapp`). From the wrist a
parent can record quick taps (feed/diaper/sleep), start/stop sleep & feed
timers, and run **cry analysis** (record a short clip → suggested bucket). This
review was triggered because the feature captures **microphone audio about a
child** on a new device surface (CLAUDE.md → "Update the log every time you touch
… consent/retention/deletion … or any user-visible legal text"). In-house pass.

**Findings / resolutions:**
- **Audio stays on-device.** The watch cry classifier
  (`watch/GraceFlareWatch/Cry/CryFeatures.swift` + `CryClassifier.swift`) is a
  line-for-line Swift port of `src/lib/cryFeatures.ts`. Like the web/phone
  `useCryAnalyzer`, it extracts features + classifies locally; **raw audio is
  never uploaded**. Only the derived `features` JSON + bucket + confidence are
  written to `cry_analyses` (same row shape as the phone) [LOW]. No change to
  the no-audio-upload privacy property → no substantive PrivacyPage rewrite
  required. **Action item:** confirm PrivacyPage's microphone/audio language
  reads as device-agnostic (covers "on your Apple Watch"); soften only if it
  currently names the phone specifically.
- **No new consent surface / no watch sign-in.** The watch never creates a
  child or an account and has no login UI; it only operates against an
  already-consented account whose Supabase session the phone relays via
  WatchConnectivity. The existing COPPA email-plus VPC gate and `children` RLS
  cover all watch-written rows (parent's own JWT, `parent_id = auth.uid()`).
  **Conclusion: no separate watch VPC gate needed** [LOW].
- **Data egress unchanged.** Watch writes hit the same Supabase PostgREST
  endpoints as the web app under the parent's JWT; no new subprocessor, no new
  third party. `/subprocessors` unchanged.
- **Mic permission disclosure.** The watch `Info.plist`
  (`watch/project/Info-WatchApp.plist`) carries `NSMicrophoneUsageDescription`
  stating audio is processed on-device and never leaves the watch — matches the
  in-product non-diagnostic framing ("a suggestion, not a diagnosis / trust your
  gut + your pediatrician") preserved in `CryView.swift` [LOW].

**Code refs:** branch `claude/apple-watch-recording-uymXk`; files under
`watch/`, `ios-watch-glue/`, `src/integrations/watch/`. No DB migration (the
`source` CHECK already allows `'watch'`/`'timer'`; `cry_analyses` unchanged).

**Outstanding (outside-counsel):** none specific to this surface beyond the
standing US-only / consumer-wellness posture. Re-review if watch audio ever
moves off-device (e.g. server-side cry classification) or if HealthKit
integration is added.

---

## 2026-06-10 — Developmental leaps ("leaps") feature — non-diagnostic guidance copy

**Scope:** `src/lib/leaps.ts` (static leap reference content + timing windows),
`src/pages/dashboard/LeapsPage.tsx`, `src/components/LeapCard.tsx`,
`src/hooks/useLeaps.tsx`, migration `20260610000000_child_leaps.sql`
(per-child leap notes table). In-house pass.
**Trigger:** New user-visible developmental-guidance copy + a new child-data
table — same consumer-wellness framing the log tracks for milestone / cry /
speech-class surfaces (CLAUDE.md → "update the log every time you touch …
user-visible legal text").
**Risk levels surfaced:**
- P0: none.
- P1: none.
- P2 (resolved):
  - **Trademark / copyright hygiene** [LOW]. The "leaps" concept is popularized
    by *The Wonder Weeks* (trademarked, with copyrighted charts/descriptions).
    Mitigation baked in from design: all leap names, summaries, and sign lists in
    `src/lib/leaps.ts` are **original Grace Flare wording** — no Wonder Weeks
    names, text, or charts are reproduced. Only the **week-timing numbers** are
    used, which are factual/uncopyrightable. No attribution or license needed.
  - **Non-diagnostic voice + disclaimer** [LOW]. Copy stays celebratory, never
    diagnostic ("may", "often", "many babies"); no "watch for delays" framing.
    `LeapsPage.tsx` carries the standing "general guidance … not medical advice"
    line, consistent with the milestone/cry/speech surfaces. No new health claim.
  - **Data egress unchanged** [LOW]. `child_leaps` is written via the same
    Supabase PostgREST endpoints under the parent's JWT; **no new subprocessor,
    no new third party, no AI call** (the static leap content ships in the
    bundle). `/subprocessors` unchanged. The optional "Ask about this leap" CTA
    routes into the existing in-app `developmental` chat skill (Anthropic, already
    disclosed) — no new egress path.
  - **Deletion / retention** [LOW]. `child_leaps` has `ON DELETE CASCADE` on both
    `child_id → children` and `parent_id → auth.users`, so it is purged by the
    existing `delete_user_account()` / `_purge_user_data()` cascade and the
    24-month inactive-account purge — no new line needed in those RPCs and no
    change to PrivacyPage § 8 retention language. RLS mirrors `sleep_day_todos`
    (SELECT via `has_partner_access`, writes via `partner_can_write`); confirmed
    no new `get_advisors` security findings post-migration.

**Code refs:** branch `claude/leaps-concept-parents-jsdnw7`; migration
`20260610000000_child_leaps` applied to live (project `ieuznbvvwdvhtirzwkly`),
verified via `information_schema.columns` + `pg_policies`.
**Outstanding:** none specific to this surface beyond the standing US-only /
consumer-wellness posture. Re-review if leap content ever becomes
AI-generated/personalized (would add an Anthropic egress path) or if any
"watch for delays" / screening framing is introduced (would shift it toward
regulated health-claim territory).

---

## 2026-06-19 — "Next Step" feed — cross-domain dashboard action copy (finance / health / milestone)

**Scope:** `src/components/NextStepFeed.tsx`, `src/hooks/useNextSteps.tsx`.
New Dashboard feed surfacing ranked, deadline-aware action prompts across
sleep / milestone / finance / health. In-house pass (legal + developmental +
financial agents).
**Trigger:** Net-new user-facing finance and health advice-adjacent microcopy
shown on the dashboard *before* the parent reaches the destination surfaces
that carry disclaimers — exactly the FTC § 5 / health-claim / financial-advice
surface this log paper-trails, even though no Privacy / Terms / consent /
retention / subprocessor / geo-block code changed.
**Risk levels surfaced:**
- P0: none. P1: none.
- P2 (resolved):
  - **Advice-disclaimer proximity** [MED → resolved]. The feed mixes finance +
    health prompts on the dashboard with no inline disclaimer; existing
    softeners live only on tap-through surfaces (`FinancialTab.tsx:179`,
    `AIChatWidget` medical disclaimer, visit-prep PDF) and `TermsPage` §3/§4.
    Resolved by adding a single combined footer rendered whenever a finance- or
    health-domain item is present: *"General guidance and reminders — not
    medical or financial advice."* (`text-[11px] muted italic`, mirroring
    `FinancialTab.tsx:179`). Not shown for sleep/milestone-only or empty/error
    states.
  - **Life-insurance product-steering** [MED → resolved]. `"a term policy brings
    peace of mind"` edged from education into product steering (insurance-
    licensing gray zone) and used a feelings/marketing voice. Rewritten to the
    neutral, comparative `"term policies are usually the low-cost option"`.
  - **Insurance-window as guarantee** [MED → resolved]. `"most plans give you a
    30-day window"` softened to `"most plans allow ~30 days — check yours"` to
    drop the implied universal entitlement (the special-enrollment window varies
    30–60 days by plan). The "Soon" urgency tier is **retained** for this item —
    the enrollment window is genuinely time-sensitive — paired with the softened
    copy (counsel-optional residual; documented, not removed).
  - **Custodial-Roth applicability** [LOW → resolved]. Savings prompt listed
    "custodial Roth" as a headline option; it requires the *child* to have
    earned income (inapplicable to an infant). Replaced with the universally
    available "HYSA": `"529, UGMA, HYSA and more"`.
  - **Milestone non-diagnostic voice** [LOW]. Copy already celebratory
    ("may be coming up"); title softened from the imperative `Encourage …` to
    `Coming up: …`, and the ✓ aria-label made milestone-specific ("Done for
    today") so the check can't be misread as logging attainment. The ✓ writes a
    transient day-scoped dismiss, never a `child_speech` `achieved` row —
    confirmed, no health-attainment claim. No new AI egress (the milestone CTA
    routes into the already-disclosed `developmental` chat skill).
  - **Data egress / retention unchanged** [LOW]. The feed only reads existing
    tables under the parent's JWT and writes finance completion back to the
    existing `parent_financial_checklist` row (status `completed`) + a
    localStorage transient for snooze/dismiss. No new table, no migration, no
    new subprocessor. `/subprocessors` unchanged; existing deletion / 24-month
    purge cascades already cover all touched tables.

**Code refs:** branch `claude/parenting-app-differentiation-z8ph7z`, PR #149.
No DB migration.
**Outstanding (deferred):**
- Two counsel-optional questions logged for the eventual outside-counsel pass:
  (a) whether "term policies are usually the low-cost option," absent any product
  recommendation or compensation, is protected general education or a state
  insurance-code "solicitation"; (b) whether a single dashboard-level
  "not medical or financial advice" footer is sufficient FTC § 5 proximity vs.
  per-item inline disclaimers.
- **Separate backend ticket (not this PR):** stale `(2025)` tax figures and
  unstamped Child Tax Credit / DCFSA numbers in
  `20260407000000_financial_checklist_overhaul.sql` and
  `supabase/functions/_shared/personas.ts`; recommend a year-keyed runtime
  config rather than re-editing applied migrations.

---

## 2026-06-19 — Phase 2 finance hero — insurance-window polish + recurring finance calendar

**Scope:** `src/lib/financeCalendar.ts` (new), `src/hooks/useNextSteps.tsx`,
`src/components/records/FinancialTab.tsx` (new "Upcoming money dates" section).
In-house pass (legal + financial agents). Builds on the Phase 2 pre-build
go/no-go memo (same date, above).
**Trigger:** Net-new user-facing finance reminder copy on the dashboard feed +
a new FinancialTab section — same FTC § 5 / financial-advice surface this log
tracks (precedent: the 2026-06-19 "Next Step" feed entry on the same file).
**Decisions / risk levels:**
- **Features 1 (insurance-window polish) and 3 (recurring calendar: tax season,
  open enrollment, birthday→savings) shipped** under the in-house GO-with-
  conditions from the pre-build memo. Implementation verified against all
  conditions:
  - Insurance window framed variable ("~N days left — check your plan" /
    "check your plan's window — it varies"); no carrier named, no guaranteed
    universal deadline. [LOW]
  - **Open-enrollment copy corrected** [MED → resolved]: initial draft said
    "Health-plan open enrollment is open / review your coverage" — misleading
    for employer-plan parents since the hardcoded window is the ACA Marketplace
    (Nov 1–Dec 15). Rewritten to "Marketplace open enrollment is open / the
    yearly ACA Marketplace window — employer plans may differ, so check yours."
  - 529/UGMA/HYSA listed comparatively, non-directive; birthday nudge benefit-
    framed, no provider named. [LOW]
  - Child Tax Credit named only as "families with kids may qualify … — see your
    checklist": **no dollar figure, no income input, no estimator** (the Feature
    2 estimator remains NO-GO pending counsel). [LOW]
  - Disclaimer present both page-level and inside the new section
    (`FinancialTab.tsx`). [LOW]
- **Estimator (Feature 2): NOT built** — remains NO-GO pending the outside-
  counsel scoping opinion logged in the pre-build memo.
**Code refs:** branch `claude/parenting-app-differentiation-z8ph7z`. No DB
migration, no edge function, no new subprocessor — data-driven reminders
computed client-side from today's date + child DOB; dismiss is a localStorage
transient only.
**Outstanding / re-flagged (now that Phase 2 drives traffic to them):**
- The tax-season string routes to checklist data carrying stale `(2025)`
  CTC/DCFSA figures — fix in flight (separate finance-figures-refresh PR).
- **Sponsored finance-firm CTA** (`is_sponsored` / `sponsor_cta_url` in
  `FinancialTab.tsx`) is live paid solicitation adjacent to children's-finance
  content — flagged by the legal pass as its own FTC § 5 / state-insurance-
  solicitation review item that needs a dedicated entry + disclosure before any
  sponsor goes live. Not introduced by Phase 2; surfaced for follow-up.

---

## 2026-06-19 — Phase 3 act-early milestone engine — Early Intervention hand-off

**Scope:** `src/components/milestones/EarlyInterventionExplainer.tsx` (new),
`src/components/milestones/MilestoneFlags.tsx`, `src/hooks/useNextSteps.tsx`
(an `act`-severity redflag feed item), and migration
`20260619163407_soften_concern_flag_language.sql` (softens 11 diagnostic
`concern_flag_language` seed strings). In-house pass (developmental design +
legal + SLP review). **Highest health-claim-sensitivity surface in the product
to date** — first Early Intervention / developmental-concern hand-off.
**Trigger:** First EI/developmental-concern hand-off; FTC § 5 health-claim and
the CLAUDE.md "milestone copy celebratory, never diagnostic" brand rule.
**Risk levels surfaced:**
- **EI explainer + redflag feed item** [LOW — PASS]. Leads with normal-variation
  reassurance before mentioning EI; header is a question ("Typical, or worth a
  check-in?"), not an assertion; no banned terms (delay/behind/abnormal/etc.).
  IDEA Part C facts verified accurate (free, state-run, birth–3, parent self-
  referral, no diagnosis needed) — and correctly says the **evaluation** is free,
  not all services (Part C § 303.521 permits sliding-scale service fees). CDC
  number `1-800-232-4636` verified; "Find my state's program" CTA opens the
  row's real `clinical_source_url` or falls back to the phone number — no
  invented URLs. The dashboard redflag item ("A skill to check in on / free to
  ask — no diagnosis needed") is reminder-framed, not an assessment claim; the
  `"redflag"` token is style/sort only and never printed to the user (verified).
- **Diagnostic `concern_flag_language` seed strings** [HIGH → resolved]. Legal
  found the pre-existing SLP-authored flag strings rendered by `MilestoneFlags`
  used diagnostic register ("red flag", "an evaluation is recommended" in the
  app's own voice, "request a hearing test", and an unsubstantiated efficacy
  claim "Research shows … significantly better outcomes"). Phase 3 amplified the
  exposure by surrounding them with reassurance. **Resolved:** the SLP advisor
  rewrote the 11 offending strings (17 others were already compliant) to non-
  diagnostic, ASHA-aligned, pediatrician-conversation framing, preserving the
  substantive signal; applied verbatim in the soften migration. The
  "Research shows…" efficacy claim was deleted (replaced with the factual,
  non-quantified "Early Intervention is free for children under 3 in the US").
- **Ordering fix** [resolved]. `MilestoneFlags` previously rendered the specific
  concern text above the reassurance; reordered so the reassuring explainer
  leads for concern/act severity.
**Code refs:** branch `claude/parenting-app-differentiation-z8ph7z`. No schema
change (the migration only UPDATEs `concern_flag_language`); no new subprocessor;
no new child-data egress (the activity CTA routes to the already-disclosed
`developmental` chat skill; the EI CTA opens a URL/tel only).
**Outstanding / for outside counsel when commissioned:**
- No `act`-severity milestone is seeded today (highest seeded tier is
  `concern`), so the `act`-only explainer line and the dashboard redflag item are
  wired but cannot fire in production yet — **QA must exercise this surface the
  moment the first `act` row is authored.**
- Counsel questions logged: (a) does a home-screen redflag-tier developmental
  reminder need a feed-level "we do not assess or diagnose your child"
  disclaimer to cure any § 5 "implied assessment" exposure; (b) confirm no
  launch state's Part C self-referral / free-evaluation rule is narrower than the
  federal floor.
- **Deploy step (human):** apply `20260619163407_soften_concern_flag_language.sql`
  to live so the softened strings ship; the diagnostic strings are live until then.

---

## 2026-06-20 — Sponsored financial content / advertising revenue model

**Scope:** First advertising revenue line in the product. Adds clearly-labeled,
first-party sponsored placements from financial firms to the Finance tab
(Records), the disclosures that make them lawful, and an AI guardrail.
**Files touched this pass:** `src/pages/PrivacyPage.tsx` (new "Advertising and
sponsored content" section), `src/pages/TermsPage.tsx` (§ 4 addition),
`src/components/.../FinancialTab.tsx` (sponsor card), supabase migrations
(`sponsor_disclosure` column), `personas.ts` (financial guardrail).
**Trigger:** Founder decision to monetise the Finance tab via sponsored
placements; resolves the follow-up item flagged in the 2026-06-19 Phase 2 entry
("Sponsored finance-firm CTA … needs a dedicated entry + disclosure before any
sponsor goes live").

**DECISION:** Grace Flare will display clearly-labeled, first-party sponsored
placements from financial firms in the Finance tab (Records), as a revenue line.
Lightweight "polish the existing sponsor flag" approach — **no ad-tracking
infra** is built or planned for this pass.

**DATA-FREE CONSTRAINT (the COPPA-safe line):** the deal structure is **flat-fee
or unattributed-CPC only**. **ZERO** user- or child-level data, identifiers, or
conversion postbacks leave Grace Flare to the sponsor; `sponsor_cta_url` carries
no tracking params; `rel="noopener noreferrer sponsored"` is preserved on the
CTA. A CPA-with-conversion-postback deal would be a COPPA disclosure event and is
**out of scope** for this pass.

**Risk levels surfaced:**
- **FTC native-ad disclosure** [resolved]. 16 CFR Part 255 / .com Disclosures
  require a clear-and-conspicuous "this is an ad" signal. Resolved via a
  prominent top-of-card "Ad · Paid placement by {sponsor}" label (not muted) plus
  an adjacent not-a-recommendation disclaimer.
- **Investment-adviser / broker-dealer exposure** [resolved]. Resolved by not
  naming or ranking specific products in editorial copy, by adjacency rules, and
  by the not-advice disclaimer. The AI `financial` persona was hardened to never
  name/recommend a specific product or provider or reference sponsored content.
- **COPPA** [resolved]. Resolved via the data-free constraint above.
- **Endorsement** [resolved]. Resolved via an explicit anti-endorsement
  disclaimer ("sponsored content is advertising, not a recommendation or
  endorsement by Grace Flare") in both Privacy and Terms.
- **Privacy/Terms promise-vs-practice** [resolved]. Resolved by shipping the
  Privacy "Advertising and sponsored content" section + the Terms § 4 addition in
  the **same release** as the sponsor card, so the documents match the practice
  the moment the feature is buildable.

**SubprocessorsPage.tsx — intentionally UNCHANGED.** A data-free advertiser is
not a subprocessor. Adding the sponsor to the subprocessor list was considered
and rejected. Revisit only if any user- or child-level data ever flows to them
(e.g. a conversion-postback deal), which would also re-open the COPPA analysis.

**OUTSTANDING — OUTSIDE COUNSEL GATE (important):** a **LIVE paid deal**
materially changes the risk profile and **should be reviewed by outside counsel
(securities-regulation specialist) before public launch.** Specifically:
(a) whether routing users to a specific securities product for pay triggers
investment-adviser / broker-dealer or solicitor-referral registration;
(b) FTC clear-and-conspicuous adequacy for the new-parent audience;
(c) confirmation the data-free CPC/flat-fee structure is not a COPPA
"disclosure". The build is **pitch-ready / demo-able now**; live activation
stays **gated** until that sign-off.

---

## 2026-06-21 — Photo-milestone feature removed; Anthropic data-flow disclosures narrowed

**Scope:** `src/pages/PrivacyPage.tsx` (§ 4 AI processing), `src/pages/FAQPage.tsx`
("Is my child's data sent to third parties?"), `src/pages/SubprocessorsPage.tsx`
(Anthropic `purpose` + `dataCategories`), plus the paywall copy in
`src/pages/Upgrade.tsx` and `src/components/UpgradeSheet.tsx`. Code: the
`supabase/functions/detect-milestone/` edge function was deleted and all
milestone-photo UI (AI "Detect from a photo" + manual photo-attach) removed.

**Trigger:** Product decision to retire all milestone-photo features (founder's
view that parents won't use them). This is a **subtractive** change — it removes a
data flow to our AI subprocessor rather than adding one.

**Risk levels surfaced (pre-review by `legal` agent):**
- **P0:** none.
- **P1 — paywall advertised a removed paid feature.** `src/pages/Upgrade.tsx`
  (full-route `/upgrade`) and `src/components/UpgradeSheet.tsx` still listed "Photo
  milestone detection" as a Flare+ perk after the feature was deleted — an
  affirmative FTC § 5 deceptive-claim exposure (selling a capability we no longer
  deliver), the more dangerous direction than a stale privacy sentence. **Resolved:**
  the perk was removed from both surfaces in this same change. Note: checkout is still
  a `RevenueCat / Stripe` stub (no money changes hands today), which is why this was
  P1 and not P0; it would have been P0 once billing went live.
- **P2 — copy hygiene (resolved):** Privacy § 4, FAQ third-party answer, and the
  Subprocessors Anthropic entry are all grammatically clean post-removal (no dangling
  conjunctions, no orphaned clauses) and no surviving sentence claims we still perform
  photo-milestone detection. The remaining Anthropic data-flow list (chat, briefings,
  weekly insights, voice-note parsing, Speech Class) was verified against the live
  edge-function set on disk — no clause for a still-shipping feature was removed.

**Verified consistent (policy-vs-code):** for this subtractive change the favorable
direction holds — the copy now claims *less* data goes to Anthropic and the code
confirms it (`detect-milestone` deleted; five Anthropic functions remain). Child
photos are still *collected/stored* (Privacy § 2, the MCP paragraph, and
`children.photo_url` avatar are correctly unchanged) — we removed only the
"sent to Anthropic for detection" claim, not a false "we never store photos" claim.

**Intentionally unchanged:** the `milestone-photos` Storage bucket, its RLS, the
`custom_milestones`/`child_speech` photo columns, and the three deletion-path
references (`delete_user_account`, `inactive-account-purge`, `delete-account`).
PrivacyPage § 8 deletion promises remain accurate. No schema migration in this change.

**Code refs:** branch `claude/remove-detect-milestone-photo-bfola9` (commit hash to
follow on merge). `CLAUDE.md` "edge functions" line updated six → five.

**Outstanding:** confirm no out-of-repo surface (App Store / Play Store listing,
marketing site, onboarding upsell) still advertises photo-milestone detection — those
live outside this repo and were not reviewable here.

---

## 2026-06-24 — Body-temperature (fever) tracking added

**Scope:** New `temperature_logs` table (`supabase/migrations/20260624000000_temperature_logs.sql`)
storing child body-temperature readings (value, °F/°C unit, method, timestamp, notes);
new Temperature section in `src/components/records/MedicalTab.tsx`; voice-log support
(`supabase/functions/parse-voice-log/index.ts`, `src/hooks/useVoiceLog.tsx`); pediatrician
PDF export (`src/services/reportDataService.ts`, `pdfReportBuilder.ts`,
`src/components/PediatricianExport.tsx`); Privacy § 2 copy.

**Trigger:** New category of child health-vitals data being collected.

**Risk levels surfaced:**
- P0: Privacy § 2's itemized "Tracking data" list under-described collected categories
  the moment temperature logging goes live (FTC § 5 / COPPA direct-notice precision).
  **Resolved** — § 2 line 31 redlined to add "body-temperature (fever)" to the enumerated list.
- P1: none.
- P2: future-proofing § 2 with an open "such as…" formulation was considered and
  declined; a closed enumerated list is more defensible for COPPA direct-notice precision.

**Confirmed unchanged (no edit required):**
- COPPA consent — temperature rows require a `child_id`, and child creation is already
  gated by the email-plus VPC flow (DB `BEFORE INSERT` trigger on `public.children`).
  Partner writes go through the existing `has_partner_access()` consent path. No new
  consent moment.
- Retention/deletion — `temperature_logs.child_id` is `ON DELETE CASCADE`, so the rows
  are purged transitively by `_purge_user_data()` / `delete_user_account()` via
  `DELETE FROM children` before the `profiles`/`auth.users` deletes. No purge-helper edit.
- `/subprocessors` — no new third party. Data flows only to Supabase (already listed) and,
  for AI features, to Anthropic under the existing § 4 "relevant logged activity" framing.

**Code refs:** branch `claude/temperature-option-a947lq` (commit hash to follow on merge).

**Outstanding:** dev verification that `temperature_logs` rows actually purge on
child/account deletion (folds into the already-pending Storage-purge e2e test). The
migration and edge-function deploy to the live project are deferred to the team's normal
deploy step — this change ships the migration file, not a production DB mutation.

## 2026-07-02 — "Visit Prep" AI pediatrician-visit questions (sixth Anthropic edge function)

**Scope:** New edge function `supabase/functions/visit-prep-questions/index.ts`
(non-streaming, invoked via `supabase.functions.invoke`, mirrors
`generate-speech-class`); migration `supabase/migrations/20260801000000_visit_prep_ai.sql`
(`pediatrician_reminders.source` column + `visit_prep_drafts` usage-trail table);
`src/pages/PrivacyPage.tsx` § 4 (+ § 9), `src/pages/FAQPage.tsx`,
`src/pages/SubprocessorsPage.tsx` (Anthropic entry), `CLAUDE.md` edge-function count.
In-house pass (US-only consumer-wellness v1 posture unchanged).

**Trigger:** New Anthropic data-egress path — a Flare+ anchor feature (one free
draft per visit for free users) that drafts up to 6 questions a parent can ask
their pediatrician, grounded in the child's real logged data.

**Data egress (new):** Per generation, sent to Anthropic under the existing DPA
(accepted 2026-05-08 — no DPA change, no new subprocessor): child first name,
age + prematurity status, visit date/type, 30-day sleep/feeding/diaper
aggregates, up to 20 recent temperature readings (fever-range readings flagged),
active/recent illness names and dates, last 5 growth measurements, undismissed
milestone-flag names, up to 50 existing `pediatrician_reminders` texts (dedupe),
and the per-child `child_memories` context block. All pulls via the caller's RLS
session client — no service-role key. Premium enforced server-side; accepted
questions persist only as ordinary `pediatrician_reminders` rows
(`source='ai_suggested'`) riding the existing include_in_report → PDF path.

**Findings / resolutions:**
- **[HIGH → fixed] PrivacyPage § 4 disclosure gap.** § 4's enumerated per-feature
  list did not name Visit Prep or its data categories (30-day health aggregates,
  temperature/illness, growth, milestone topics, reminder text, saved notes) —
  the same deceptive-by-omission pattern (FTC § 5) the 2026-06-06 Speech Class
  entry classified HIGH. **Resolved:** Visit Prep added to the § 4 feature list
  with a per-feature data sentence; ships in the same release as the feature
  (lockstep). "Last reviewed" timestamp bumped.
- **[HIGH → fixed] Pre-existing lockstep drift discovered.** FAQ "Is my child's
  data sent to third parties?" and the SubprocessorsPage Anthropic
  `purpose`/`dataCategories` had silently dropped Speech Class (live since
  2026-06-06) and needed Visit Prep. **Resolved:** both surfaces re-synced to
  § 4's feature list and per-feature data buckets.
- **[HIGH → fixed] Unbackable "30 days" Anthropic-retention claims.** The
  2026-05-08 DPA audit softened § 4 and SubprocessorsPage but missed
  PrivacyPage § 9 ("no more than 30 days") and the FAQ deletion answer
  ("Anthropic deletes … within 30 days") — contractual claims the DPA does not
  back. **Resolved:** both softened to the "limited period … per Anthropic's
  then-current Usage Policy" framing. Pre-existing; magnified by this feature's
  larger health-data payload.
- **[MED → fixed] Deferred-care risk on fever/illness data.** The feature frames
  live fever-range readings and ongoing illnesses as material "to bring to" a
  possibly weeks-away visit, with no urgent-care off-ramp. **Resolved:**
  server-stamped urgent-care sentence appended to the pinned disclaimer
  ("If your child seems unwell right now — especially any fever in a baby under
  3 months — call your pediatrician or seek care promptly rather than waiting
  for this visit."), plus a system-prompt rule never to suggest waiting for the
  visit to address an active concern or characterize severity.
- **[LOW] Non-diagnosis posture otherwise verified.** Fixed disclaimer pinned in
  code and stamped server-side (model copy never trusted); prompt rules ban
  advice/diagnosis/dosing/treatment, ban delay/at-risk framing, and cast
  milestone flags as neutral check-in topics — consistent with the 2026-06-06
  anti-delay hardening. Defensive JSON validation caps at 6 questions and clamps
  categories.
- **[LOW] Data minimization.** `doctor_name` stripped from the Anthropic payload
  (kept `visit_type`) — third-party personal data with near-zero model value.
- **[LOW] Paywall bright line #4 clears.** Visit Prep is additive question
  drafting; free red-flag / EI surfaces untouched; one free draft per visit
  preserved on the free tier.

**COPPA posture:** No new consent moment. All inputs are already-collected data
gated by the email-plus VPC + direct-notice flow; Anthropic is an existing § 5
processor operating under documented DPA instructions, so this is processor use,
not a third-party "disclosure" requiring separate opt-in under the 2025
amendments. Each transmission is parent-initiated (the parent taps generate),
supporting the non-material-change classification under Privacy § 11 (no 30-day
notice, no renewed VPC) — same reasoning as Speech Class. § 4 accuracy is
treated as a condition of direct-notice validity (16 CFR § 312.4(d)), hence the
lockstep ship.

**Retention/deletion:** `visit_prep_drafts.user_id → auth.users ON DELETE
CASCADE` and `child_id → children ON DELETE CASCADE`, so account deletion, the
24-month inactive purge (both end in `DELETE FROM auth.users` inside
`_purge_user_data()`), and single-child deletion all cover it transitively —
`voice_parse_events` pattern; no purge-RPC edit (correct). Rows hold only
(user, child, visit_date, timestamp). RLS: self-scoped INSERT/SELECT only, no
UPDATE/DELETE, no partner path (entitlement record, not shared child data).

**Code refs:** branch `claude/ai-strategy-claude-api-xlijae`; `CLAUDE.md`
edge-function line updated five → six.

**Outstanding:**
- Fold `visit_prep_drafts` (and `pediatrician_reminders` presence in
  `_purge_user_data()`'s table list) into the still-pending deletion e2e test
  (P1, 2026-05-09).
- Frontend must render the returned `disclaimer` string on the suggestion list
  before acceptance (the PDF path already carries its own disclaimer).
- Counsel questions for the standing outside-counsel pass: (a) whether a new AI
  flow of already-collected child health data to an already-disclosed processor
  is a "material change" needing renewed VPC under § 312.5(a)(1), or whether
  parent-elective per-generation invocation suffices; (b) whether the enumerated
  § 4 list should be restructured with a bounded catch-all to reduce recurring
  lockstep-drift risk (re-raises 2026-06-06 outstanding (b) — this pass caught
  the second drift incident).

---

## 2026-07-04 — Finance tab engagement rework — staged checklist, firsts, growth teaser

**Scope:** `src/components/records/FinancialTab.tsx` (rework), `src/lib/financeStages.ts`
(new, pure staging/grouping logic), `src/lib/savingsProjection.ts` (extraction),
`src/components/financial/SavingsGrowthCalculator.tsx` (disclaimer + reference-return
copy). In-house pass (UX + financial agents pre-build; QA agent post-build).
**Trigger:** Net-new user-facing finance copy and a computed dollar projection on the
FinancialTab — the FTC § 5 / financial-advice surface this log tracks (precedent:
both 2026-06-19 entries, 2026-06-20 sponsored-content entry). `financeCalendar.ts`
header contract requires new finance copy to route through legal/financial review.
**Decisions / risk levels:**
- **Growth teaser (computed projection)** [MED → resolved]: a "$X put in → ≈ $Y by 18"
  pairing computed client-side from the existing calculator's `project()` ($100/mo,
  7%/yr default). Conditions met: contributed and total ALWAYS shown together (never
  the total alone); "hypothetical illustration … not a guarantee" rendered in the same
  visual unit as the numbers; no product, provider, or rate-of-return promise; no
  contribution solicitation ("add $X to hit your goal" patterns expressly prohibited
  in the spec). This is an illustration of arithmetic, not the NO-GO estimator
  (Feature 2, 2026-06-19) — no income input, no benefit-eligibility output.
- **Calculator reference-return copy** [MED → resolved]: interim draft "~7%/yr before
  inflation" was factually inverted (≈10% is the historical nominal figure; ≈7% is
  real). QA caught it; final copy drops the historical claim ("a common planning
  assumption"). Calculator footer now carries the "hypothetical illustration, not a
  guarantee or investment advice; consult a licensed financial advisor" disclaimer it
  previously lacked (the most number-heavy surface on the page had the weakest
  disclaimer — closed).
- **Insurance-window copy harmonized** [LOW]: banner previously said "30-day window,"
  checklist said "30–60 days." Unified: "plans typically allow 30–60 days — act
  within 30 to be safe, and check your plan." Countdown shows only days 0–30 from
  actual DOB; after day 30 it degrades to neutral "enrollment windows vary — check
  your plan" (no missed/guilt framing). Pre-birth (`is_expected`) bug fixed: no
  countdown before the window legally opens at birth.
- **Seasonal copy hedges** [LOW]: tax season now "file by ~Apr 15" (was "open now"
  from Jan 15, premature vs. IRS e-file opening); Marketplace open enrollment adds
  "some state marketplaces run longer; employer plans vary."
- **Sponsored-content posture strengthened** [LOW]: sponsored items are now
  (a) categorically excluded from the editorial "Next Step" slot — closes an
  unlabeled-ad exposure where a sponsored row could have been promoted as the app's
  recommendation with no disclosure; (b) never trigger celebration moments; (c) keep
  the "Ad · Paid placement by {name}" label visible even in the new collapsed card
  state (an ad may be collapsed, never unlabeled). Disclosure wording unchanged from
  the 2026-06-20 entry.
- **"Financial firsts" celebrations** [LOW]: completion copy is neutral on product
  choice (no "great choice" endorsement framing), celebrates the checkbox never a
  dollar amount or balance (income-sensitivity + no account aggregation), and
  estate-planning completions (will/guardian/beneficiaries) get calm acknowledgement,
  no confetti. No streaks — rejected as manufactured urgency on a money surface.
- **Age-staged checklist** [LOW]: relevance grouping only reorders/collapses; no item
  is hidden or deleted, missed-deadline items remain visible with neutral copy.
**Code refs:** branch `claude/finance-tab-engagement-x84xns`, PR #171. No DB
migration, no edge function, no new subprocessor, no new data collection — staging is
computed client-side from existing checklist rows + child DOB; nudge dismiss is
localStorage only. Live `financial_checklist_items` verified (17 post-ladder rows)
against the client stage map before ship.
**Outstanding:**
- Stale `(2024)` DCFSA figure in the legacy seed row (sort 82) re-flagged — needs the
  separate deliberate figures-refresh migration promised in the 2026-06-19 reconcile
  header; not shipped here (no dollar figures from memory).
- "Trump-era"-titled seed rows: cut/rewrite decision deferred to founder (content,
  not legal, blocker).
## 2026-07-05 — Onboarding restructure (5→4 steps) — consent-path review

**Reviewer:** in-house (Claude pass, UX-research implementation branch
`claude/baby-app-tracking-ux-xtvr4l`). **Risk: LOW.**

**What changed:** `OnboardingWizard.tsx` required path shrinks from 5 steps to
4 (name → DOB → born-early → primary interest). The partner-invite step was
removed from the required path and reappears as an optional card on the
post-completion welcome screen, reusing the existing `PartnerRolePicker` +
`InviteShareSheet` flow (`partner_invitations` pattern unchanged). A
plain-language expectation line was added above the final "Finish setup"
button: "Next: we'll send a quick confirmation email to verify it's you —
takes about a minute."

**COPPA analysis — no consent moment altered:**
- The CoppaDirectNotice modal (16 CFR § 312.4(c)) still renders before the
  child INSERT, now on step 4 instead of step 5 — sequencing relative to the
  data-collection event is unchanged: direct notice → typed-name attestation →
  `send-vpc-email` (email #2) → `vpc_completed_at` → child INSERT. The
  `BEFORE INSERT` DB trigger remains the enforcement backstop.
- The new expectation copy is disclosure-enhancing (reduces surprise at the
  VPC wall); it makes no representation beyond what the flow does.
- Partner-invitee consent moment (AcceptInvite checkbox +
  `consent_acknowledged_at` stamp) is untouched; moving the *inviter's* entry
  point to the welcome screen does not change the invitee flow.
- `has_partner` semantics: now stamped `false` at completion and flipped
  `true` only when an invite is actually generated — more accurate than the
  prior intent-based answer. Not a consent field; no notice impact.

**Production-bug remediation (same pass):** live `profiles` table was missing
`primary_interest` and `has_partner` even though migration
`20260425000000_onboarding_profile_fields` was recorded in
`schema_migrations` — the onboarding completion UPDATE had been silently
failing. Re-applied idempotently as `20260705000000_restore_onboarding_profile_fields`
(live version `20260705014227`) and regenerated `types.ts`. No consent or
notice fields were affected; `onboarding_completed_at` writes were unaffected
because PostgREST rejected the whole UPDATE — meaning some completed
onboardings may lack `onboarding_completed_at`/`primary_interest` backfill.
**Outstanding (P2):** decide whether to backfill `onboarding_completed_at`
for affected accounts (cosmetic; wizard re-render guard keys off children
existing, so no user-facing loop was reported).
**RESOLVED 2026-07-05:** backfilled on live for the 3 affected accounts —
`onboarding_completed_at` set from the account's earliest child `created_at`,
`has_partner` derived from active `partner_access` rows (all false).
`primary_interest` is unrecoverable (never persisted) and remains NULL, which
the app tolerates; affected users can be re-asked in-app if desired.

**Also touched:** `VpcGateMessage.tsx` — dark-mode styling only (`dark:`
variants); copy and behavior unchanged.

## 2026-07-05 — Child Context v1, Phase 1 (backend) — new child-data categories + Anthropic egress

**Reviewer:** in-house (Claude pass, branch `claude/child-context-milestones-c6ynw2`,
PR #173). **Risk: LOW today / MEDIUM if Phase 2 ships without the notice updates below.**

**What changed (backend only — no UI writes these fields yet):**
- Migration `20260805000000_child_interests_temperament` (applied to live
  2026-07-05): `children.interests text[] NOT NULL DEFAULT '{}'` and
  `children.temperament text`, both parent-selected, both optional.
- **Data-minimization by design:** `interests` is constrained by a DB CHECK to a
  fixed 10-item activity allowlist (music, books, movement, water_play, animals,
  vehicles, outdoors, food_exploring, building, pretend_play; max 6) —
  deliberately NOT free text, so no arbitrary child prose enters this column.
  `temperament` is one of four fixed values (easygoing / sensitive / spirited /
  slow_to_warm) or NULL. Widening either list requires a new migration.
- `get_child_profile` RPC returns both keys; RLS posture unchanged
  (SECURITY INVOKER, `children` policies filter).

**New Anthropic egress (16 CFR § 312 / Privacy § 4 analysis):** when set, the
two fields flow to Anthropic, PBC on: chat (`[CHILD PROFILE]` system block +
`get_child_profile` tool results), briefing, next-step-peek, and extract-memory
(dedupe context). Covered by the executed Anthropic DPA (2026-05-08 entry) — same
purpose limitation, no-training posture, and SCCs; no new subprocessor.

**Disclosure gap (accepted for this phase, remediation committed):**
PrivacyPage § 4 currently enumerates "your child's first name, age, and the
relevant logged activity" — parent-selected interests/temperament are none of
those, so § 4 is under-inclusive once the fields carry data. **Mitigating fact:
no collection UI exists yet.** Every live row has `interests = '{}'` and
`temperament = NULL`, and every egress site is guarded to omit empty values, so
NOTHING actually egresses as of this entry.
**Commitment:** PrivacyPage § 2 (collection) + § 4 (AI egress) and
`CoppaDirectNotice.tsx` ("what we collect") will be updated in the SAME PR,
before any collection UI (Phase 2 of the plan) is user-reachable; the PR also
adds retroactive disclosure of the live `child_memories` AI-memory store (a
pre-existing gap found in this review — § 4 only obliquely references it via
Visit Prep "saved notes"). Materiality: additive optional fields, same
processing purposes, prospective notice — treated as a non-material change not
triggering renewed VPC under the email-plus program; reasoning mirrors the
2026-05-08 zero-dwell analysis.

**Outstanding (blocks Phase 2 merge, tracked in PR #173 checklist):**
- PrivacyPage § 2 + § 4 rewrite (interests/temperament + `child_memories`).
- CoppaDirectNotice "what we collect" addition.
- "Last reviewed" timestamp bump on PrivacyPage.
- Parent-facing review/delete surface for `child_memories` (the "About {child}"
  hub, Phase 3) — closes the § 312.6 review-rights gap for AI-extracted notes.

## 2026-07-05 — Child Context v1, Phases 2–5 — notice updates shipped

**Reviewer:** in-house (Claude pass, same PR as the Phase 1 entry above).
**Risk: LOW.**

**What changed (frontend notice layer):**
- PrivacyPage § 2: child-profile bullet now enumerates "optional interests and
  temperament you select from a fixed list"; new **AI memory** bullet discloses
  the `child_memories` store in plain language — short factual notes our AI
  assistants save from chats, briefings, and weekly insights (or parent-added),
  viewable/editable/deletable at any time in Profile → About your child.
- PrivacyPage § 4: the chat/briefings/insights egress clause now also names
  "any interests and temperament you selected, and the saved AI-memory notes
  described in § 2" as data transmitted to Anthropic. The DPA, no-training,
  abuse-monitoring, SCC, and 48-hour-breach sentences are untouched (locked
  language).
- `CoppaDirectNotice.tsx` "What we collect": appended "optional interests and
  temperament you choose from a fixed list" and "short AI-generated notes about
  your child that you can review, edit, and delete." Attestation mechanics
  (typed-name signature, checkboxes, acknowledgement stamping) unchanged.
- PrivacyPage "Last reviewed" bumped to July 5, 2026 (Effective date unchanged).

**Analysis:**
- Closes every notice commitment recorded in the Phase 1 entry above: § 2 + § 4
  rewrite, direct-notice addition, and timestamp bump all land in the same PR
  as the collection UI (Phase 2), so no interests/temperament data is collected
  before the notices describe it — the disclosure gap accepted in Phase 1 never
  becomes live under-disclosure.
- `child_memories` retroactive-disclosure remediation is now **COMPLETE**:
  the store is disclosed in § 2 and § 4 and in the direct notice, and the
  "About {child}" hub (`/dashboard/child-context`, this PR) gives parents
  view/edit/pin/delete-one/delete-all over individual memories plus editing of
  interests/temperament — satisfying the 16 CFR § 312.6 review/deletion rights
  for AI-extracted notes.
- Materiality: additive optional fields and disclosure of an existing store
  under the same processing purposes and the executed Anthropic DPA; prospective
  notice, no new subprocessor — non-material change, no renewed VPC required
  (reasoning per the Phase 1 entry and the 2026-05-08 zero-dwell analysis).

## 2026-07-19 — Activities feature: new Anthropic edge function `generate-activity-plan` + `child_activities` table

**Reviewer:** in-house (Claude pass, backend batch of the Activities plan).
**Risk: LOW.**

**What changed:**
- New Anthropic-invoking edge function `generate-activity-plan` (the seventh:
  chat, briefing, weekly-insights, parse-voice-log, generate-speech-class,
  visit-prep-questions, generate-activity-plan). Generates a 7-day play plan
  ("Weekly Play Plan", Flare+ feature on the Milestones tab) using the
  `developmental` persona.
- **Data sent to Anthropic:** child first name, age in months, prematurity
  status and corrected age, parent-selected interests and temperament (both
  from the fixed allowlists established in the 2026-07-05 Child Context
  entries), and the titles of curated library activities recently marked
  "Tried it". No free-text child data, no logs, no photos.
- **Premium gate is server-side:** the function re-checks `subscriptions`
  (tier = 'plus', status active/trialing) and returns 403 `premium_required`
  otherwise — the Flare+ gate cannot be bypassed by calling the function
  directly. Guardrail prompt rules mirror generate-speech-class verbatim:
  never diagnose, never "behind"/"delayed", neutral past_window framing,
  fixed non-medical-advice disclaimer, plus an always-supervise rule.
- New table `public.child_activities` stores only **bounded slugs**
  (`activity_slug` referencing client-side static content in
  `src/data/activityLibrary.ts`) plus a date — no free text about the child
  (same COPPA data-minimization posture as the interests/temperament
  allowlists). New table `public.activity_plans` mirrors
  `speech_practice_plans` (RLS via has_partner_access / partner_can_write;
  child_id + parent_id ON DELETE CASCADE cover the deletion promise — no
  `delete_user_account()` change needed).
- **PrivacyPage § 4 updated in the same change:** the AI-feature enumeration
  now names the Weekly Play Plan and a new clause discloses exactly what it
  sends (first name, age/corrected age, selected interests and temperament,
  recently-tried activity titles).

**Analysis:** additive Flare+ feature under the same processing purposes, the
same processor (Anthropic, executed DPA of 2026-05-08), and no new
subprocessor; disclosure ships with (not after) the feature. Non-material
change — no renewed VPC required (reasoning per the 2026-07-05 Child Context
entries and the 2026-05-08 zero-dwell analysis).

## 2026-07-19 — Activities feature, frontend batch: direct-notice enumeration + Privacy timestamp

**Reviewer:** in-house (Claude pass, frontend batch of the Activities plan).
**Risk: LOW.**

**What changed:**
- `CoppaDirectNotice.tsx` "What we collect" enumeration now includes "play
  activities you mark as tried" alongside the existing tracked-data categories,
  matching the new `child_activities` table (bounded slugs only, per the
  2026-07-19 backend entry).
- `PrivacyPage.tsx` "Last reviewed" bumped to July 19, 2026, per the
  convention of bumping the timestamp whenever § 4 changes (the § 4 Weekly
  Play Plan disclosure itself landed with the backend batch).

**Analysis:** disclosure-only frontend follow-through of the backend entry
above; no new data category beyond what that entry analyzed, no new
subprocessor, no renewed VPC required.

---

## 2026-08-08 — Communication-cue milestone batch: 15 catalog rows + flag copy

**Reviewer:** in-house (Claude pass — SLP advisor authored, QA verified).
**Risk: LOW.**

**Scope:** migrations `20260821000000_communication_cue_milestones.sql` (15 new
`speech` catalog rows closing verbal/non-verbal communication-cue gaps vs ASHA
communicative milestones and CDC Learn the Signs. Act Early. 2022) and
`20260822000000_communication_cue_flag_copy.sql` (SLP-authored
`concern_flag_language` on 6 of the 15, plus reconciliation of 2 pre-existing
rows). Both applied to live via MCP.

**What changed on the flag surface** (treated as legally reviewed since the
2026-06-19 Phase 3 entry):
- 6 new developmental-concern strings, all written to the softened 2026-06-19
  conventions: norm first, then "bring up with your pediatrician, who can tell
  you whether an evaluation would help" — no diagnostic register, no app-voice
  evaluation recommendation, no efficacy claims.
- The factual EI line ("Early Intervention is free for children under 3 in the
  US") now appears on a second row — the M-CHAT-weighted declarative-pointing
  flag (`concern`, fires at 16 mo). Same already-approved sentence, no new
  claim; consistent with Part C § 303.521 (the *evaluation* is free).
- `Shows objects to share interest` retargeted from pointing to object-showing
  and adjusted concern→watch, 16→15 mo (the declarative-pointing signal moved
  to its own row so it fires exactly once). `Imitates actions` narrowed to
  actions/gestures (sound-imitation now on `Copies sounds you make`); its
  month/severity untouched.
- 9 of the 15 new rows intentionally carry no flag (single consolidated
  "gestures by 12 months" flag instead of three duplicate banners; culturally
  variable or already-covered signals left unflagged) — reduces
  over-flagging/anxiety exposure rather than adding to it.

**Analysis:** catalog copy is celebratory, second person, non-diagnostic per
brand rule; no new data category, no new subprocessor, no new child-data
egress, no consent/retention/deletion surface touched, no renewed VPC
required. Two `concern`-severity rows correctly route through the existing
EarlyInterventionExplainer reassurance-first surface reviewed on 2026-06-19.

---

## 2026-08-28 — Baby Signs feature, frontend batch: `child_signs` disclosure + direct-notice enumeration

**Reviewer:** in-house (Claude pass, frontend batch of the Baby Signs plan).
**Risk: LOW.**

**What changed:**
- New Flare+ feature "Baby Signs" (`/dashboard/signs`): a staged, ASL-based
  sign-language program with per-child progress tracking. All program content
  is a static client-side library (`src/data/signLibrary.ts`) — no AI
  involvement, no edge function, no child-data egress of any kind.
- New table `public.child_signs` (backend batch) stores only **bounded slugs**
  (`sign_slug` referencing the static library) plus a status from a fixed
  three-value set (`introduced`/`emerging`/`signing`) and an optional
  first-signed date — no free text about the child (same COPPA
  data-minimization posture as `child_activities` and the
  interests/temperament allowlists). RLS mirrors `child_activities`
  (has_partner_access / partner_can_write; rows are owner-keyed via
  `children.parent_id` per the 2026-06-06 sleep_day_todos convention;
  child_id + parent_id ON DELETE CASCADE cover the deletion promise — no
  `delete_user_account()` change needed).
- `CoppaDirectNotice.tsx` "What we collect" enumeration now includes
  "sign-language signs you mark as introduced or used" alongside the existing
  tracked-data categories, matching the new `child_signs` table.
- **No PrivacyPage § 4 change needed:** the feature is a static client-side
  library with no AI processing and no new subprocessor, so the AI-feature
  enumeration is unaffected (unlike the 2026-07-19 `generate-activity-plan`
  entry, which added Anthropic egress).

**Analysis:** additive Flare+ feature, bounded-slug data only, no new
subprocessor, no new egress; disclosure ships with (not after) the feature.
Non-material change — no renewed VPC required (reasoning per the 2026-07-19
Activities entries and the 2026-05-08 zero-dwell analysis).

---

## 2026-08-28 — Account consolidation: juliabogdan22@ made primary, matt.alksninis@ demoted to co-parent

**Reviewer:** in-house (Claude pass, founder-directed).
**Risk: LOW** (data-subject-initiated consolidation of two accounts belonging
to the same household, covering the same child).

**Scope:** a live-data operation on project `ieuznbvvwdvhtirzwkly`, not a code
change. No migration file — the work was one-off DML, recorded here because it
touched a consent record and performed a deletion.

**What happened.** Two accounts were tracking the same infant (identical DOB
2026-04-18) under two names: `matt.alksninis@gmail.com` / "Layla" (created
2026-04-24) and `juliabogdan22@gmail.com` / "Lulu" (created 2026-05-23). At the
account holder's request the household consolidated onto Julia's account as
primary, with Matt retained as co-parent.

1. **Partner link.** Inserted `partner_access` (owner = Julia, partner = Matt,
   role `coparent`, status `active`) and set `profiles.has_partner = true` on
   Julia. `consent_acknowledged_at` was stamped at insert time.
2. **Data migration.** Matt's child-scoped records were repointed onto Julia's
   child rather than discarded, because his account held the newborn month
   (Apr 24 – May 23) that Julia's account never had. Tables under child-scoped
   RLS kept `parent_id = Matt` so the app still attributes those entries to him
   as co-parent; tables under parent-scoped RLS had `parent_id` repointed to
   Julia, without which she could not have read her own child's records.
3. **Deletions.** The duplicate child row was deleted, cascading away 429
   machine-generated `child_memories` (all `source_function` in briefing /
   chat / weekly-insights / sleep-triage, none pinned, none parent-authored),
   253 stale notifications, and 18 of Matt's AI chat threads.
4. **Backup.** Every affected row (964 total) was snapshotted to schema
   `merge_backup_20260828` before any destructive step.

**Consent analysis.** The `partner_access` row was written server-side rather
than through `accept_partner_invitation`, so it bypassed the T3 invitee
consent screen added 2026-05-07. This is acceptable here and **is not a
precedent for bypassing that flow**: the invitee (Matt) is the same natural
person who requested the link, so the consent moment the screen exists to
capture was satisfied directly, and `consent_acknowledged_at` records it.
Julia's VPC remains intact and unaffected (`vpc_method = 'email-plus'`,
completed 2026-05-23); the surviving child sits under her already-verified
consent. No new data category, subprocessor, or egress path.

**Deletion analysis.** All deletions were of the requesting user's own data,
initiated by that user, and are consistent with the Privacy § 8 deletion
promise. Nothing belonging to Julia was deleted. Where the two accounts held
conflicting records for the same event (12 speech milestones, 1 milestone
flag, 3 sleep entries), the merge preserved the earliest true achievement date
and Julia's copy of the event, so consolidation did not silently rewrite the
child's record in either direction.

**Follow-up:** a third account, `matthew.alksninis@gmail.com` (created
2026-05-09, one sign-in, its own near-empty "Layla"), was found during
verification and deliberately **left untouched** — outside the requested
scope. It should be consolidated or deleted separately on the owner's
instruction. The `merge_backup_20260828` schema should be dropped once the
merge is confirmed good in the running app.

---

## 2026-08-28 — Log-by-voice retired; voice-transcript data flow to Anthropic removed

**Scope:** `src/pages/PrivacyPage.tsx` (§ 4 AI processing), `src/pages/FAQPage.tsx`
("Is my child's data sent to third parties?"), `src/pages/SubprocessorsPage.tsx`
(Anthropic `purpose` + `dataCategories`). Code: the
`supabase/functions/parse-voice-log/` edge function was deleted along with
`src/components/VoiceQuickLog.tsx`, `src/components/VoiceQuickLogButton.tsx`, and
`src/hooks/useVoiceLog.tsx`; the mic card was removed from `Dashboard.tsx` and
`CaregiverHome.tsx`.

**Trigger:** Product decision to retire the log-by-voice feature. Like the
2026-06-21 photo-milestone removal, this is a **subtractive** change — it removes a
data flow to our AI subprocessor rather than adding one.

**Risk levels surfaced (in-house review, this change):**
- **P0:** none.
- **P1 — a live edge function outlives the disclosure that covered it.** Deleting
  `supabase/functions/parse-voice-log/` from the repo does not undeploy it; the
  function stays ACTIVE on the Supabase project until it is removed by hand in the
  dashboard (there is no MCP delete tool — same gap noted for `detect-milestone` on
  2026-06-21). While deployed it still accepts an authenticated request and forwards a
  transcript to Anthropic — a data flow Privacy § 4, the FAQ, and `/subprocessors` no
  longer disclose as of this change. **Resolution:** tracked as the first outstanding
  item below; it must be deleted in the Supabase dashboard, and until it is, the
  disclosure gap is real (mitigated only by the fact that no shipped client calls it).
- **P1 — store listing advertises a removed capability.** The App Store description
  draft in `tasks/todo.md` § listing copy claimed "Log feeds, sleep, and diapers in two
  taps — or by voice, hands-free". Selling a capability we no longer deliver is the
  FTC § 5 deceptive-claim direction that was P1 on the photo removal. **Resolved** in
  the repo copy; the *live* store listing is out of repo — see outstanding.
- **P2 — privacy-label accuracy (resolved).** `tasks/todo.md`'s Apple privacy-label
  matrix listed "User Content → Audio Data: Yes" sourced to voice logs. The row stays
  **Yes** — `useSpeechRecognition` still backs mic dictation in `AIChatWidget` — but its
  source was corrected to AI-chat dictation. Speech is transcribed to text and the
  audio itself is still never uploaded or retained, so the answer to Apple's question is
  unchanged; only the justification moved.
- **P2 — copy hygiene (resolved).** Privacy § 4, the FAQ third-party answer, and the
  Subprocessors Anthropic entry read cleanly post-removal (no dangling conjunctions, no
  orphaned clauses), and no surviving sentence claims we parse voice notes. The
  remaining Anthropic data-flow list (chat, briefings, weekly insights, Visit Prep,
  Speech Class, Weekly Play Plan) was checked against the edge functions still on disk —
  no clause for a still-shipping feature was removed.

**Verified consistent (policy-vs-code):** the favorable direction holds — the copy now
claims *less* data goes to Anthropic and the code confirms it (`parse-voice-log`
deleted from the repo; six Anthropic-invoking functions remain), subject to the P1
undeploy item above.

**Intentionally unchanged (no schema migration, no data loss):**
- `public.voice_parse_events` (table, RLS policies, index) is left as a harmless orphan,
  matching the photo-removal precedent. It still references `auth.users ON DELETE
  CASCADE`, so it keeps purging through `_purge_user_data()` / the final
  `DELETE FROM auth.users` — **Privacy § 8 deletion promises remain accurate.**
- The `source` CHECK constraints on the log tables still permit `'voice'`. Historical
  rows logged by voice are parent data, not feature code: they keep rendering (the
  "Voice" chip in `EventDetailsPopover`) and keep their null-`ended_at` handling in
  `sleepTodo` / `useActiveSleep`. Nothing was rewritten or deleted.

**Product regression accepted by the founder (not a legal item, recorded for the
trail):** caregiver-role partners had no logging affordance other than the voice card
(`DashboardLayout` short-circuits the caregiver role to `CaregiverHome` on every
route, so they never reach the per-tab log forms). The founder chose to remove voice
and leave that gap rather than build a replacement surface in this change; a code
comment in `CaregiverHome.tsx` records it.

**Code refs:** branch `claude/remove-log-by-voice-0pmm90` (commit hash to follow on
merge). `CLAUDE.md` "edge functions" line updated seven → six.

**Outstanding:**
1. **Delete the deployed `parse-voice-log` function in the Supabase dashboard** — until
   then a live endpoint carries an undisclosed transcript flow to Anthropic (P1 above).
2. Redeploy `generate-speech-class`; its prompt no longer tells parents to voice-log.
3. Confirm no out-of-repo surface (App Store / Play Store listing, marketing site,
   onboarding upsell, screenshots) still advertises voice logging — those live outside
   this repo and were not reviewable here.

---

## 2026-08-28 — Additional users gated behind Flare+ + owner-controlled shut-off

*Correction: this migration was merged 2026-08-28 but not applied to live until 2026-09-30 23:45 UTC, and it was superseded on 2026-10-02. See the 2026-09-30 entry "Additional users: free 1 / Flare+ 2" for the real timeline.*

**Scope reviewed:** `supabase/migrations/20260828100000_partner_seats_flare_plus.sql`
(seat helpers, RLS access functions, seat triggers, `accept_partner_invitation`,
`set_partner_access_paused`), `src/components/PartnerManagement.tsx`,
`src/components/OnboardingWizard.tsx` (step 7 invite card),
`src/pages/AcceptInvite.tsx`, `src/hooks/useCurrentRole.tsx`,
`supabase/functions/check-notifications/index.ts` (partner fan-out).

**What changed (product):** additional users on an account — the 2nd and 3rd
person, i.e. co-parent / caregiver / viewer — are now a Flare+ feature. Free
tier: zero seats. Flare+: two. The primary parent can pause any additional
user's access at any time and restore it later, alongside the existing
permanent removal.

**Why this is a legal-log item.** `accept_partner_invitation` is the RPC that
stamps `partner_access.consent_acknowledged_at` (T3, 2026-05-07). It was
modified, and the set of people who can read a child's record changed.

**Consent flow — unchanged and verified.** The invitee still checks the
Privacy/Terms consent box in `AcceptInvite.tsx`, and the RPC still stamps
`consent_acknowledged_at = now()` on insert (and preserves any earlier stamp
via `COALESCE` on the conflict path). The only reordering is that the
invitation is marked `accepted` before the `partner_access` insert, so the
invite's own pending seat is not double-counted; both statements run in one
transaction, so a rejected insert rolls the invitation back to `pending`. No
consent moment was removed, weakened, or moved.

**Data-minimisation direction is favourable.** Every change here *narrows* who
can read a child's record:
- `has_partner_access` / `partner_can_write` / `can_access_child` now also
  require an active or trialing Flare+ subscription on the owner. A lapsed
  subscription auto-suspends every additional user at the RLS layer.
- `useCurrentRole` now filters `status = 'active'`, so a paused or revoked
  partner no longer resolves to a co-parent role in the UI.
- `check-notifications` no longer fans push out to partners of a non-Flare+
  owner (it runs on the service role, so RLS would not have filtered them).

**Retention / deletion promises — unaffected.** No rows are deleted by this
change and no new personal data is collected. `paused_at` is a timestamp on an
existing row. `partner_access` still cascades from `auth.users`, so
`_purge_user_data()` and the final `DELETE FROM auth.users` behave exactly as
before — **Privacy § 8 deletion language remains accurate.** No new
subprocessor, no new egress, no change to any AI data flow.

**Risk noted and accepted by the founder (P2, product not legal):** existing
free-tier accounts that already have an active partner lose that partner's
access on deploy. Nothing is deleted and access returns the moment the owner
subscribes, and `PartnerManagement.tsx` shows an explicit "Shared access is on
hold" banner explaining why and how to restore it. If any such account exists
in production at deploy time, notify those owners out-of-band — a co-parent
silently losing sight of their child's record is a support and trust problem
even though it is not a privacy one.

**Outstanding:** none blocking. If Flare+ seat counts change, update
`partner_seat_limit()` and `MAX_ADDITIONAL_USERS` in `src/lib/partnerInvite.ts`
together.

---

## 2026-08-28 — In-app AI chat removed; conversational data flow to Anthropic ends

**Scope:** `src/pages/PrivacyPage.tsx` (§ 2 collection, § 3 purposes, § 4 AI processing),
`src/pages/FAQPage.tsx` ("What do the AI features do?" + the third-party answer),
`src/pages/SubprocessorsPage.tsx` (Supabase and Anthropic entries),
`src/pages/TermsPage.tsx` § 3 (not-medical-advice list), `src/pages/Auth.tsx` signup
disclosure, `src/pages/AcceptInvite.tsx` partner-consent list,
`src/components/CoppaDirectNotice.tsx` (COPPA direct notice),
`src/pages/dashboard/ProfilePage.tsx` and `ChildContextPage.tsx`. Code: deleted
`AIChatWidget`, `chatOpener`, `useChatHistory`, `useChatUsage`, `ShareWeekCard`, and
`TalkThisThroughButton`, plus every handoff into the chat (Leap card, milestone flags,
sleep plan, Next Steps, three Records tabs).

**Trigger:** Product decision to keep AI *insights* only and remove the ability for a
parent to converse with the AI. Subtractive for the largest free-text data flow we had.

**Risk levels surfaced (in-house review, this change):**
- **P0:** none.
- **P1 — the `chat` edge function stays deployed, and still accepts free-form input.**
  `SpeechInsightsPanel` (Word & Sound Journal) posts a single prompt to
  `/functions/v1/chat` with `skill: "slp"` and renders the streamed answer inline. That
  is a one-shot insight, not a conversation, and the founder asked to keep insights — so
  the function was **not** deleted. But it still takes an arbitrary `messages[]` array
  from any authenticated caller, so a determined user (or a future developer) can still
  converse with it outside the UI. The disclosure is therefore written to match the
  endpoint's real capability, not just the UI: § 4 covers the Word & Sound Journal flow
  explicitly. **Follow-up:** narrow the function's request contract to the insight shape
  (single prompt, fixed persona, no multi-turn history) so "no chat" is enforced by the
  server and not only by the absence of a button. Tracked below.
- **P1 — retained chat history must not be misdescribed as deleted.** Prior
  conversations remain in `chat_conversations` / `chat_messages` (no destructive
  migration). Deleting the § 2 "Chat data" line would have implied we no longer hold it.
  **Resolved:** § 2 now carries a "Chat history (historical)" entry stating the feature
  was removed on 2026-08-28, that no new chat data is created, that saved conversations
  are still stored and exportable from Profile, and that account deletion removes them —
  all three of which are true in code (`ProfilePage` export still includes
  `chatConversations`; `_purge_user_data()` still covers both tables).
- **P2 — AI-memory provenance (resolved).** § 2 described AI-memory notes as saved
  "from your chats, briefings, and weekly insights". Chat was a real memory source
  (`fireExtractMemory` fired from `chat/index.ts`), so the sentence was accurate until
  now and would have become false. Narrowed to briefings and weekly insights, which is
  what still writes memories.
- **P2 — no deceptive paywall claim.** Unlike the photo-milestone removal, chat was
  never sold as a Flare+ perk: `PREMIUM_FEATURES` has no chat entry, and the only
  upgrade prompt was the free-tier message counter inside the widget, which is deleted
  with it. Nothing in `Upgrade.tsx` or `UpgradeSheet.tsx` needed a change. Verified by
  grep, not assumption.
- **P2 — escalation copy no longer routes to a bot.** Speech Class and Weekly Play Plan
  rendered "<red flag> — ask the <persona> chat." With no chat, that copy would have
  dead-ended a parent on a red-flag row. Both now read "worth raising with your
  pediatrician" / "a speech-language pathologist", and the two generator prompts were
  changed to point at a professional rather than "the relevant chat persona". This is a
  safety-relevant improvement, not just copy hygiene.

**Verified consistent (policy-vs-code):** the favorable direction holds — the copy now
claims *less* data goes to Anthropic and the code confirms it (no conversational UI, no
new chat rows). Every surviving § 4 clause was checked against a function still on disk;
the Word & Sound Journal insight flow was **added** to § 4 and `/subprocessors` because
it was previously covered only implicitly by the chat clause and would otherwise have
become an undisclosed flow.

**Intentionally unchanged (no schema migration, no data loss):**
- `chat_conversations` and `chat_messages`, their RLS, and their deletion paths.
  Historical conversations are parent data; they stay exportable and stay covered by
  `delete_user_account()` / `_purge_user_data()`.
- `_shared/personas.ts` — still the source of truth for `next-step-peek`,
  `generate-speech-class`, `generate-activity-plan`, and the retained insight endpoint.
- `TRIAGE_CONTENT` in `src/lib/sleepTriage.ts` (~845 lines of authored sleep guidance
  carrying `chatPrompt` fields and "Open the chat" copy). It has had **no consumer since
  the SleepTriageCard was removed** — it was already dead before this change. Left in
  place because deleting authored clinical copy is a product call, not cleanup. It is
  not user-visible, so it creates no disclosure risk; it should be either revived or
  deleted deliberately.

**Product changes the founder should know about (not legal items):** the "Share the
week" home card is gone entirely (it existed only to open the chat), as are the "Ask
about this leap", "Try an activity at home", "Talk to Sleep Coach about this", and
"Talk this through" buttons. The Next Steps feed keeps its inline AI answer — only the
"Continue in chat" button below it was removed — and its deeplink kind was renamed
`chat` → `ask`. One consequence worth watching: the retained function's free-tier quota
(10 requests per UTC day) now gates the Word & Sound Journal insight alone, and the
counter that used to explain it lived in the deleted widget. The 429 body was reworded
for that caller and `SpeechInsightsPanel` now renders it, so a free parent who runs out
sees "they reset at midnight UTC, or upgrade to Flare+" instead of a generic failure.

**Code refs:** branch `claude/remove-log-by-voice-0pmm90` (commit hash to follow on
merge). `CLAUDE.md` gained a standing "no conversational AI" convention.

**Outstanding:**
1. **Narrow the `chat` edge function to the insight contract** (P1 above), or move the
   Word & Sound Journal insight onto its own function and delete `chat` outright.
2. Redeploy `next-step-peek`, `generate-speech-class`, and `generate-activity-plan` —
   all three carry prompt changes in this commit.
3. Confirm no out-of-repo surface (App Store / Play listing, marketing site,
   screenshots, onboarding upsell) still advertises an AI chat or "ask the AI anything".

---

## 2026-08-29 — Word & Sound Journal renamed "Word Journal"; journal entries added to the pediatrician PDF

**Reviewer:** in-house (Claude pass).
**Risk: LOW.**

**What changed:**
- **Product rename, not a data change.** The "Word & Sound Journal" is now the
  "Word Journal". The feature drops its babble/sound framing and tracks words
  only. The underlying table (`public.speech_journal`) and its
  `word_or_sound` column are **unchanged** — no migration, no data loss, no
  RLS change, and every existing row (including any babble a parent logged
  under the old framing) stays readable, editable, exportable, and covered by
  `delete_user_account()` / `_purge_user_data()` exactly as before.
- **PrivacyPage § 4** re-worded in three places: the AI-feature enumeration now
  says "speech-development insights in the Word Journal", and the two
  data-transmitted clauses (Word Journal insights, Speech Class) now say "up to
  30 of the most recently logged words" instead of "words or sounds". The
  bound (30 entries) and the recipient (Anthropic) are unchanged — this narrows
  the described payload to match the feature, it does not widen it.
- **`/subprocessors`** (Anthropic row, purpose + dataCategories) re-worded to
  match § 4 verbatim. Same three substitutions; no subprocessor added, removed,
  or re-scoped, so **no 30-day advance notice under Privacy § 5 is triggered**.
- **Pediatrician PDF gains a "Word Journal" section.** `fetchReportData` now
  reads `speech_journal` rows inside the selected date range plus an all-time
  distinct-word count; `pdfReportBuilder` renders the counts, the age benchmark
  (labelled as corrected age for a premature child), and up to the 50 most
  recent words with their dates and parent-written context. The section is
  **included by default with its own checkbox to exclude it** — opt-out, seeded
  on like the seven existing sections in `PediatricianExport.tsx` — and is
  omitted entirely when the child has no entries.
- *(Correction 2026-09-30: not applied to live until the 2026-09-30 batch — see the 2026-09-30 "Additional users" entry.)*
- **RLS fix — `public.speech_journal` moved onto the `child_id` access pivot**
  (`20260829000000_speech_journal_child_pivot_rls.sql`). This table was the last
  one still running the original 2026-03 `FOR ALL` policy pivoted on the
  client-supplied `parent_id`; it was omitted from all 17 tables covered by
  `20260820000000_child_pivot_log_rls.sql`. Two consequences, both documented in
  that migration's own header: (a) words logged by a co-parent were invisible to
  the child's owner, because `has_partner_access` is directional and resolves
  owner→partner only; and (b) a read-only viewer could write, because a FOR ALL
  policy with no WITH CHECK reuses USING, and the client stamps its own uid into
  `parent_id`. Now four per-verb policies on `can_access_child` /
  `can_write_child`, matching the other 17 tables.

**Correction (same-day, pre-merge):** an earlier draft of this entry described
the report section as "opt-in per export". It is opt-**out** — the checkbox is
seeded on, like the other seven. Corrected above. No user-facing text relied on
the wrong wording; the error was confined to this log, but it is noted here
because this log is the paper trail and a silent edit would defeat that.

**Analysis:** No new subprocessor, no new egress, and no new data category.
The PDF is generated **client-side** (jsPDF) from data the parent already
owns and can already download in full from Profile → Export My Data, and it
goes only where the parent chooses to send it — so surfacing journal entries
in it creates no third-party disclosure and no new § 4 or § 5 obligation.
`pediatrician_exports` continues to log only the export event and date range,
never the content.

The RLS fix is **not** a breach or an over-disclosure event: the broken policy
was too *narrow* on reads (an owner could not see a co-parent's rows) and never
exposed one family's data to another — `has_partner_access` still required an
active `partner_access` row. The write hole let a read-only *viewer* already
inside the child's circle write journal rows; it is closed now. No notification
obligation is triggered. The accuracy motive is the point worth recording: a
report that silently undercounts vocabulary beside a screening benchmark is a
misleading clinical artifact, which is a § 5 deceptive-practice concern in a
way that a merely incomplete UI list is not. The new PDF copy carries a non-diagnostic qualifier
("Parent-logged vocabulary. Counts reflect what the parent recorded, not a
formal language assessment.") under the report's existing disclaimer block,
consistent with the 2026-06-19 act-early milestone entry's framing rule: the
report presents observations for a clinician to interpret, it does not screen.
Non-material change — no renewed VPC required.

**Code refs:** branch `claude/word-journal-pediatrician-report-ssq6hn`.
`src/components/WordSoundJournal.tsx` → `src/components/WordJournal.tsx`;
`src/lib/vocabBenchmarks.ts` (new, extracted from `SpeechInsightsPanel` so the
in-app panel and the PDF quote the same benchmark table);
`src/services/reportDataService.ts`; `src/services/pdfReportBuilder.ts`;
`src/components/PediatricianExport.tsx`; `PrivacyPage.tsx`;
`SubprocessorsPage.tsx`.

**Outstanding:** the migration must be applied to live (Supabase MCP
`apply_migration`) — it is written but **not yet applied**; until it is, the
co-parent visibility gap above is still open in production. The
`word_or_sound` column name is now a legacy
mismatch with the feature name; it is internal-only (never user-visible) and
renaming it would require a live migration plus redeploys of `weekly-insights`
and `generate-speech-class` for no user-facing benefit. Code comments at each
call site record the reason.

## 2026-09-04 — Feed Coach night-awareness: overnight feeding-frequency claims

**Trigger:** a parent reported the Feed Coach card showing "It's been 5h 41m
since Lulu's last feed — Consider a feed" at 06:32, and saying so all night.
The card compared elapsed time against a flat age threshold with no concept of
night. The fix (PR #222, branch `claude/night-feed-recommendations-ycy52v`)
adds night-aware states, and with them a batch of new in-product clinical
numbers about *overnight* feeding that did not previously exist anywhere in
the product.

**Why this is logged.** Feeding guidance is not in CLAUDE.md's enumerated
log-required list (Privacy / Terms / FAQ / consent / retention / deletion /
subprocessor / geo-block), and the pre-existing `feedCoach.ts` carries no
entry. It is logged anyway on the founder's decision, following the precedent
set by the 2026-06-19 sleep-guidance entry: in-product clinical numbers get a
verbatim-cited evidence base. The FTC § 5 exposure here is a card that tells a
parent a long overnight gap is normal — going quiet is an implicit claim, and
an implicit claim is still a claim.

**Claims now rendered in product** (`src/lib/feedCoach.ts`,
`feedGuidanceForAge`). Per corrected-age bracket: typical night feeds, longest
normal night stretch, and a `maxNormalNightStretchHours` ceiling above which
the card re-escalates rather than reassuring.

| Bracket | Typical night feeds | Longest normal stretch | Ceiling |
|---|---|---|---|
| newborn (<1 mo) | 2–3 | about 4 hours | 4h |
| 1–3 mo | 1–3 | 4–6 hours | 6h |
| 3–6 mo | 0–2 | 6–8 hours | 8h |
| 6–12 mo | 0–1 | 8–11 hours | 11h |
| 12 mo+ | usually none | 10–12 hours | 12h |

Plus `OVERNIGHT_WAKE_THRESHOLD_HOURS = 4` (the overnight wake-to-feed nudge)
and a preemie rule: `wakeToFeedOvernight` stays on for `is_premature` children
through 3 months **corrected**, not 1.

**Evidence base (cited verbatim alongside each clinical number):**

- **Newborn 8–12 feeds/24h and the wake-a-newborn-past-~4-hours rule** —
  *Technical Report: Breastfeeding and the Use of Human Milk*, Meek JY,
  Noble L, Pediatrics 2022;150(1):e2022057989
  (https://doi.org/10.1542/peds.2022-057989), with the accompanying
  *Policy Statement*, Pediatrics 2022;150(1):e2022057988
  (https://doi.org/10.1542/peds.2022-057988). **Attribution note:** the
  feed-frequency and 4-hour figures sit in the Technical Report and the
  AAP consumer guidance at healthychildren.org ("How Often and How Much
  Should Your Baby Eat?"), **not** in the Policy Statement, whose scope is
  the exclusive-breastfeeding recommendation. Cite the Technical Report.
- **Exit criterion for the wake-to-feed rule** — birth-weight regain (AAP
  expects by ~10–14 days) plus adequate ongoing gain plus pediatrician
  sign-off. This is the criterion AAP actually states; the product
  approximates it with corrected age because the app cannot know weight
  status. The approximation is disclosed in-product only indirectly, via
  the standing hedge below. **Recorded as a known gap** — see Outstanding.
- **Frequent feeding in jaundiced newborns (a population that will sleep
  through and should not)** — *Clinical Practice Guideline Revision:
  Management of Hyperbilirubinemia in the Newborn Infant 35 or More Weeks
  of Gestation*, Kemper AR et al., Pediatrics 2022;150(3):e2022058859
  (https://doi.org/10.1542/peds.2022-058859).
- **Absence of an infant sleep-duration recommendation under 4 months** —
  *Recommended Amount of Sleep for Pediatric Populations: A Consensus
  Statement of the American Academy of Sleep Medicine*, Paruthi S et al.,
  J Clin Sleep Med 2016;12(6):785-786
  (https://doi.org/10.5664/jcsm.5866). AASM declined to recommend for
  under-4-months because normal variation is too wide. This is why the
  1–3 mo copy is the softest of the five brackets.

All four references were verified against PubMed on 2026-09-04 (authors,
journal, volume/issue, DOI). See Outstanding for what that verification does
and does not cover.

**Disclaimer posture:** no new in-product disclaimer. The existing "General
guidance — not medical advice" footer on the card is retained unconditionally
and is covered by `TermsPage.tsx` § 4 ("Service Is Not Medical Advice").
Three copy rules were adopted as hard constraints and are enforced by unit
test, not convention:

1. **No wellness assertion about an individual child.** Population facts only
   ("long night stretches are normal at this age"), never "{Name} is doing
   great" or "that's right in range for this age". The deceptive-practice
   risk of a silent card is that silence reads as affirmative reassurance in
   the rare case where a long stretch is illness, dehydration or undiagnosed
   slow gain. An earlier draft of this change asserted the baby "slept" a
   duration that was actually a feed gap, inferred with no sleep data at all;
   it was caught in review and removed.
2. **No nudge away from feeding.** Dropping the "Consider a feed" pill is
   permitted; "there's no need to wake {Name}" is not — it is a directive
   against feeding aimed at a parent whose child may be in the wake-to-feed
   population. Also removed in review.
3. **No "should sleep through by X" claim.** Night feeds past 6 months are
   normal and are a clinician conversation.

Every overnight state where the wake-to-feed rule has lapsed carries a
standing deferral: "If your pediatrician asked you to wake {Name} for feeds,
keep following that." This is the primary mitigation for the corrected-age
approximation above.

**Data flow:** none. Deterministic client-side logic, no Anthropic egress, no
new tables, no migration, no new personal-data categories. Reads existing
`children` columns (`date_of_birth`, `due_date`, `is_premature`,
`night_start_time`) and existing feeding/sleep logs. No renewed VPC required;
no direct-notice enumeration change.

**Code refs:** `src/lib/feedCoach.ts`, `src/lib/nightWindow.ts` (new),
`src/hooks/useNightWindow.ts` (new),
`src/components/feeding/FeedCoachCard.tsx`.

**Outstanding:**
- **PubMed verification covered provenance, not content.** It confirms the
  four papers exist, are correctly attributed, and that the DOIs resolve. It
  does **not** confirm the specific hour figures above appear in those
  documents — the bracket numbers were drafted from an advisor's paraphrase
  from memory. Someone must diff each figure against the current AAP text at
  healthychildren.org and the Technical Report. AAP periodically re-words the
  newborn wake-to-feed line. **This check was explicitly deferred past merge**
  on the founder's decision of 2026-09-04, having been raised and declined
  twice — the numbers are live in production unverified against source, and
  this line is the record of that. It is the first thing to close if a
  regulator or a clinician ever questions the figures.
- **The corrected-age proxy is a known approximation.** AAP's wake-to-feed
  rule exits on weight regain, not a birthday. `children.birth_weight_oz` and
  the `weight_logs` table already exist, so a criteria-based exit is
  computable without a migration. Until then a 5-week-old who has not
  regained birth weight sees the 1–3 mo framing, mitigated only by the
  pediatrician hedge. Tracked as a product follow-up.

---

## 2026-09-07 — Home-screen Next steps retired; `next-step-peek` data flow to Anthropic removed

**Scope:** `src/pages/PrivacyPage.tsx` (§ 4 AI processing — feature list and the
per-feature payload inventory), `src/pages/FAQPage.tsx` ("Is this medical advice?"
and "Is my child's data sent to third parties?"), `src/pages/SubprocessorsPage.tsx`
(Anthropic `purpose` + `dataCategories`). Code: `supabase/functions/next-step-peek/`
deleted along with `src/components/NextStepFeed.tsx`, `src/hooks/useNextSteps.tsx`,
`src/hooks/useNextStepPeek.tsx`, `src/lib/nextSteps.ts` (+ its test), and
`src/lib/skills.ts`. The briefing's `focus` field was cut and its `watch` field made
nullable in `supabase/functions/briefing/index.ts`.

**Trigger:** Product decision to remove the Home "Next steps" feed and de-duplicate
the Today card. Like the 2026-08-28 log-by-voice removal and the 2026-06-21
photo-milestone removal, this is a **subtractive** change — it removes a data flow to
our AI subprocessor rather than adding one.

**Risk levels surfaced (in-house review, this change):**
- **P0:** none.
- **P1 — a live edge function outlives the disclosure that covered it.** Deleting
  `supabase/functions/next-step-peek/` from the repo does not undeploy it; the function
  stays ACTIVE on the Supabase project until removed by hand in the dashboard (no MCP
  delete tool — the same gap recorded for `detect-milestone` on 2026-06-21 and
  `parse-voice-log` on 2026-08-28). While deployed it still accepts an authenticated
  request and forwards child data to Anthropic — a flow that Privacy § 4, the FAQ, and
  `/subprocessors` no longer disclose as of this change. **Resolution:** first
  outstanding item below. Mitigated by the fact that no shipped client calls it once
  this branch merges.
- **P2 — over-disclosure pending this edit (resolved).** Between the code removal and
  this copy pass, three pages named "Next Step suggestions" as an active Anthropic
  data flow and described a payload we no longer send. Over-disclosure is the
  favourable direction — it claims *more* egress than exists, so there is no § 5
  deceptive-claim exposure — but it is drift on pages carrying a "Last reviewed"
  timestamp. Resolved in this change; both timestamps bumped to September 7, 2026.
  `Effective:` dates unchanged, per the 2026-08-29 precedent: narrowing a disclosed
  data flow is not a new term.
- **P2 — AI output-safety improvement (not a legal defect, recorded).** The briefing's
  `watch` field was presenting a *logging gap* as a *physiological finding* — one
  production output told a parent her 4-month-old's "sleep is running shorter than her
  typical 27-29 hours" from a 48-hour window in which she had simply logged less. The
  prompt now states that a sparse window means NOT RECORDED and forbids comparing it
  against a baseline. This is not a medical-advice claim under our disclaimers, but an
  inference presented with more confidence than the data supports is the direction from
  which such a claim would arise, so it is logged here. The same pass removed a
  prompt-driven nag that asked parents to log more diapers and asserted the absence
  "prevents us from checking hydration and digestion" — an implied clinical inference
  we do not back.

**Verified consistent (policy-vs-code):** the favourable direction holds — the copy now
claims *less* data goes to Anthropic and the code confirms it (`next-step-peek` deleted
from the repo; five Anthropic-invoking functions remain besides `chat`), subject to the
P1 undeploy item above. `CLAUDE.md` edge-function line updated seven → six.

**Intentionally unchanged (no schema migration, no data loss):**
- **No table was orphaned.** Next-steps snooze/dismiss state was localStorage-only
  (`nextstep_milestone_dismissed_*`, `nextstep_finance_dismissed_*`,
  `nextstep_fincal_*`). The two mutations that reached Postgres wrote to
  `parent_financial_checklist` and `milestone_flags`, both of which have live non-Next-Step
  consumers (`FinancialTab`, `MilestoneFlags`). Nothing to drop; **Privacy § 8 deletion
  promises are unaffected.**
- The three orphaned localStorage key families are left in place on existing devices,
  matching the `voice_parse_events` precedent of 2026-08-28. They hold no personal data
  beyond child/parent UUIDs already present in that origin's storage, are never read
  again, and clear with site data.

**Escalation paths checked (product-safety, recorded for the trail):** the feed's
`redflag` tier was the Home mirror of act-severity milestone flags. That pathway is
fully served by `MilestoneFlags.tsx` + `EarlyInterventionExplainer` on the Milestones
page, including the Early Intervention hand-off reviewed on 2026-06-19. Finance
deadline reminders retain their own next-step row in `FinancialTab`; Visit Prep remains
reachable from the header stethoscope. **No escalation or referral path was removed —
only its duplicate on Home.**

**Code refs:** branch `claude/sleep-diaper-next-steps-review-k3ngrb`, PR #233.

**Outstanding:**
1. **Delete the deployed `next-step-peek` function in the Supabase dashboard** — until
   then a live endpoint carries an undisclosed child-data flow to Anthropic (P1 above).
2. Confirm no out-of-repo surface (App Store / Play Store listing, marketing site,
   onboarding upsell, screenshots) advertises the Home "Next steps" feed — those live
   outside this repo and were not reviewable here.

---

## 2026-09-30 — Additional users: free 1 / Flare+ 2 (first time any seat limit reaches live); lapse keeps the longest-standing partner

**Reviewer:** in-house (Claude backend pass, QA Fix-required round addressed;
founder-approved pricing decision). **Risk level:** Low — on live this is a
narrowing, and nobody loses access at apply time.

**Scope reviewed:** `supabase/migrations/20260828100000_partner_seats_flare_plus.sql`
(applied to live 2026-09-30 by a separate session, unhardened; see the timeline below),
`supabase/migrations/20260930100000_free_partner_seat.sql`
(new `partner_within_entitlement()` helper; `partner_seat_limit`,
`has_partner_access`, `partner_can_write`, `can_access_child`,
`can_write_child`, both seat triggers and `accept_partner_invitation`
re-created; EXECUTE lock-down on every partner function),
`supabase/migrations/20260930110000_set_partner_role.sql`,
`supabase/functions/check-notifications/index.ts` (partner push fan-out).

**Correction to the record: what actually happened on live, from `supabase_migrations.schema_migrations`.**
- **2026-08-28 → 2026-09-30 23:45 UTC:** `20260828100000_partner_seats_flare_plus.sql` was merged to `main` on 2026-08-28 but **not applied to live**. During that period there was **no seat limit and no Flare+ gate**. Any account could share with any number of invited adults. Partner Remove and Pause were broken in the app (Pause called a missing RPC; Remove wrote a missing `paused_at` column). So the 2026-08-28 entry describes behaviour that never shipped in that window.
- **2026-09-30 23:45 UTC:** the **unhardened** version of `20260828100000` was applied to live by a separate Claude session, not this review's apply. It was recorded twice, as versions `20260930234524` and `20260930234538`. `20260829000000` and `20260830000000` went in alongside it (`20260930234601`, `20260930234610`), and both were re-applied as no-ops at 2026-10-01 10:58 UTC. Effects from that point:
  - **Free accounts at 0 seats**, so `FLARE_PLUS_REQUIRED` blocked every free-tier invite and accept.
  - `owner_has_plus`, `partner_seat_limit` and `partner_seats_used` were **callable by the anon key and signed-in users**. Anyone could look up any user's Flare+ status and caregiver count by uuid.
  - `can_access_child` had **no `auth.uid()` guard**, so any caller could probe whether another user can see a given child.
- **2026-10-01 11:00–11:02 UTC:** that same session revoked the three helpers from anon and authenticated (`partner_seat_helpers_revoke_client_roles`) and locked down the trigger functions and the anon grant on `set_partner_access_paused` (`partner_seat_trigger_fns_revoke`). The disclosure exposure closed at that point.
- **2026-10-02:** this review applied `20260930100000` and `20260930110000`. They went in as three MCP migrations: `free_partner_seat_1_functions`, `free_partner_seat_2_index_and_acl` and `set_partner_role`. This replaced the Flare+-only rule with free 1 / Flare+ 2, added the entitlement rule, guarded `can_access_child`, and asserted the full EXECUTE matrix. Verified on live with `has_function_privilege`:
  - internal helpers are not executable by anon or authenticated;
  - client RPCs are executable by authenticated only;
  - RLS helpers are pinned to `auth.uid()`.
  The seat triggers kept their existing definitions and picked up the new function bodies, so no trigger was recreated.

**Interim blast radius (2026-09-30 23:45 → 2026-10-02):**
- 1 active partner, on a Flare+ owner, was within the limit throughout. **Nobody was suspended.**
- No new invites were created. The only pending invite had already expired.
- The anon-callable helpers returned only booleans and counts, not child data. There is no API log evidence of calls in the retained window, so this cannot be ruled in or out beyond about 24h.

**What changes on live (the effective diff):** unlimited additional users →
**free: 1** (the owner + 1, typically the co-parent) / **Flare+: 2**. That is a
**narrowing** of who can be invited to see a child's record. When Flare+
lapses, the **longest-standing** partner (earliest `partner_access.created_at`,
i.e. first acceptance; paused partners keep their place in that order) keeps
access and anyone beyond the free entitlement is suspended at the RLS layer
until renewal. Nothing is deleted. Owners also gain, for the first time on
live, a reversible Pause (a paused partner still occupies a seat) and an
owner-only role change (`set_partner_role`).

**Blast radius at apply time (read-only count on live, 2026-09-30):** 1 active
`partner_access` row, whose owner holds an active Flare+ subscription (1 of 2
seats used — unaffected), and 1 pending invitation that has already expired
(grants nothing; does not count toward a seat). **Nobody is suspended and no
existing access changes when this batch lands.** No owner is over the new
limit.

**Why this is a legal-log item.** `accept_partner_invitation` — the RPC that
stamps `partner_access.consent_acknowledged_at` (T3, 2026-05-07) — is
re-created, and the set of people who can read a child's record changes.

**Consent flow — unchanged and verified.** Relative to what is on live, the
only behavioural addition to `accept_partner_invitation` is that the
`partner_access` insert now passes the seat trigger (`SEAT_LIMIT_REACHED:` on
an over-limit accept, rolling back in the same transaction — the invitation
returns to pending). The Flare+-required check that `20260828100000` adds is
removed again by `20260930100000`. The invitee still checks the Privacy/Terms
consent box in `AcceptInvite.tsx`; the RPC still stamps
`consent_acknowledged_at = now()` on insert and preserves an earlier stamp via
`COALESCE` on the conflict path. No consent moment is removed, weakened, or
moved. The direct notice at Add Child already discloses sharing with
"co-parents or caregivers you explicitly invite". Anonymous callers can no
longer execute `accept_partner_invitation` (it always required a signed-in
user; the grant was simply never revoked).

**Data-minimisation direction — narrows on live.** Unlimited → 1 (free) or 2
(Flare+). Reads and writes suspend together on lapse: `can_write_child` is
brought under the same entitlement rule as the read helpers, so an
over-entitlement partner can neither read nor write. `can_access_child` gains
the `_user_id = auth.uid()` guard `can_write_child` already had, so a signed-in
user can no longer call it over PostgREST to probe whether *another* user can
see a given child (all 95 live RLS policies that call these helpers already
pass `auth.uid()`; verified read-only). The internal seat / subscription
helpers (`owner_has_plus`, `partner_seats_used`, `partner_seat_limit`,
`partner_within_entitlement`) are not executable by anon or signed-in users —
they take an arbitrary user id and would otherwise disclose a stranger's
subscription status and caregiver count.

**Push notifications match access.** `check-notifications` previously (in the
repo, never deployed with this logic — live runs an older build) skipped
partner pushes unless the owner had Flare+. It now fans out only to partners
for whom `partner_within_entitlement(owner, partner)` is true — the same rule
RLS uses — so a suspended partner gets no push and the retained partner still
does. **Not deployed in this change**; ships with the next check-notifications
deploy.

**Same batch — two other merged-but-unapplied migrations, and what users
experienced meanwhile.** The frontend has depended on all three since late
August, so between merge and this apply:
- **`20260828100000` (partner seats / pause):** owners tapping **Pause** got an
  error (the `set_partner_access_paused` RPC did not exist), and **Remove
  partner** failed too — the client's revoke UPDATE writes `paused_at`, a column
  that did not exist on live, so PostgREST rejected the whole update. Partners
  kept their access throughout; nobody could be removed from the app UI (the
  owner could not revoke access in-app during this window).
- **`20260829000000_speech_journal_child_pivot_rls.sql`:** the 2026-08-29 entry
  above records this RLS fix as done; it was not live. Meanwhile Word Journal
  entries written by a co-parent were **invisible to the child's owner**, and a
  **read-only viewer could create, edit and delete** Word Journal entries
  (the old `FOR ALL` policy reused USING as WITH CHECK). Live exposure is small:
  one `speech_journal` row exists, authored by the child's own owner; no
  partner-authored rows. Applied in this batch.
- **`20260830000000_child_tracking_schedule.sql`:** the "day starts at" / night
  start setting **would not save** (the `day_start_time` / `night_start_time`
  columns did not exist); totals stayed on the midnight default. No personal
  data implication. Applied in this batch.

**Policy-vs-code grep (Privacy / Terms / FAQ):** searched `PrivacyPage.tsx`,
`TermsPage.tsx`, `FAQPage.tsx` for `partner`, `co-parent`, `caregiver`,
`additional user`, `invite`, `Flare+`, `premium`, `subscription`. **No seat-count
or Flare+-only partner language found.** Privacy § 5 ("Co-parents or caregivers
you explicitly invite via the Partner Access feature"), Terms § 6 ("any partners
you invite") and FAQ ("Can I share access with my partner or caregiver? Yes…")
are tier- and count-agnostic and remain accurate. No policy-page edit required.

**Retention / deletion promises — unaffected.** No rows deleted, one new
nullable column (`partner_access.paused_at`), no new personal data, no new
subprocessor or egress, no AI data-flow change. `partner_access` still cascades
from `auth.users`; `_purge_user_data()` is untouched — **Privacy § 8 deletion
language remains accurate.**

**Owner-only role change (`20260930110000_set_partner_role.sql`).**
`set_partner_role(_partner_id, _role)` lets the owner move a seat-holding
(active or paused) partner between coparent / caregiver / viewer. Owner-scoped
by `owner_id = auth.uid()`; role validated against the `partner_role` enum; not
executable by anon. It does not touch `consent_acknowledged_at`, status, or seat
seniority — a role change is not a new sharing grant (the same adult keeps the
same read access), so no new consent moment is required. Demoting to viewer
removes write access immediately. The owner could already do this via a direct
table UPDATE under the existing owner UPDATE policy; the RPC widens nothing.

**Apply order (one batch, in version order):** `20260828100000` →
`20260829000000` → `20260830000000` → `20260930100000` → `20260930110000`.

**Outstanding (not legal-blocking):**
1. Deploy `check-notifications` (after the batch lands — it calls
   `partner_within_entitlement`). Diff the live source first: live is an older
   build than the repo.
2. Client copy/seat math (`src/lib/partnerInvite.ts` `limit = isPremium ? 2 : 0`,
   `describePartnerError`, `PartnerManagement.tsx` free-tier teaser and lapsed
   banner, `Upgrade.tsx` "Multi-caregiver sync") still describes sharing as
   Flare+-only; frontend follow-up.

---

## 2026-09-30 — Unused `TRIAGE_CONTENT` sleep-guidance table deleted; birth-weight recovery copy limited to the first 4 weeks

**Reviewer:** in-house (Claude pass, founder-approved in session). **Risk level:** Low. No new data flow, and no change to disclosures.

**What changed:**
- **Deleted from `src/lib/sleepTriage.ts`:** the `TRIAGE_CONTENT` table, `lookupContent`, and the `TriageContent` type (~940 lines). The 2026-08-28 entry above left this authored sleep-guidance copy in place pending "a product call". The founder made that call on 2026-09-30: delete it. It had no consumer and still pointed parents to the removed in-app chat ("Open the chat…"). It was never user-visible, so removing it changes nothing a parent sees and removes no escalation path.
- **Changed in `GrowthPage.tsx`:** the "Back to birth weight" copy is now limited to the first 28 days after the date of birth, via `isInBirthWeightRecoveryWindow` in `src/lib/childAge.ts`. That covers the celebration banner, the goal progress card, and the "vs birth" sub-label. Outside the window the label reads "Since birth". The Growth setup prompt says "see growth since birth" instead. This fixes a 7-month-old being told "Back to birth weight — great job!"; the copy stays celebratory, not diagnostic.

**Code refs:** branch `claude/growth-birth-weight-and-triage-cleanup`.

## 2026-09-30 — Production audit: three retired AI functions still ACTIVE; two repo functions never deployed

**Reviewer:** in-house (Claude pass, founder session). **Risk level:** P1 until the retired functions are deleted.

**Finding (live `list_edge_functions`, project `ieuznbvvwdvhtirzwkly`, 2026-09-30):**
- `detect-milestone` (retired 2026-06-21), `parse-voice-log` (retired 2026-08-28) and `next-step-peek` (retired 2026-09-07) are all still **ACTIVE**. Each sends child data to Anthropic, and none is disclosed in Privacy § 4 or `/subprocessors` any more. The app no longer calls them, but the endpoints still accept requests. This closes nothing from the 2026-06-21, 2026-08-28 and 2026-09-07 entries: their "delete the deployed function" follow-ups are still open.
- `visit-prep-questions` and `send-visit-reminder-email` exist in the repo but were **never deployed**. Visit Prep (called from `useVisitPrepQuestions`) therefore cannot work in production, and visit reminder emails from `check-notifications` fail. These are availability bugs, not disclosure gaps: both flows are already disclosed.
- Root cause: `deploy-functions.yml` listed 7 of 14 functions by hand, and nothing removed retired ones.

**What changed in this PR:** CI now deploys every function in `supabase/functions/`, with each function's `verify_jwt` pinned in `supabase/config.toml` to its live value. `CLAUDE.md` now lists all seven functions that call Anthropic, including `extract-memory`, and records that the three retired functions were still live.

**Outstanding:**
1. Delete `detect-milestone`, `parse-voice-log` and `next-step-peek` from production (founder approval required; deletion is irreversible).
2. Deploy the repo's functions once the founder has reviewed what changes for the functions whose live copy is older than the repo.

## 2026-09-30 — Flare+ paywall: unsubstantiated claims removed

**Reviewer:** in-house (Claude legal pre-review, founder-approved).

**Scope:** `src/pages/Upgrade.tsx` (subhead, perk list, yearly-plan badge, footer
under the trial CTA), `src/components/UpgradeSheet.tsx` (`FEATURE_HOOK` copy, perk
list, footer), `src/components/OnboardingWizard.tsx` (speech-interest preview and
step-7 feature list). Copy only — no layout, pricing, gating, or checkout-stub change.

**Trigger:** in-house pre-review of the Flare+ paywall ahead of paid checkout. The
paywall made objective, verifiable claims — clinical review, accuracy percentages,
a timing tolerance — for which no substantiation exists. Under FTC Act § 5 an
objective claim needs a reasonable basis *before* it is made; a health-adjacent
claim aimed at parents of infants is read strictly. The facts that make these
claims unsupportable:
- **No pediatrician has reviewed any content.** The only "pediatrician" reviewer is
  an AI dev-agent persona (`.claude/agents/pediatrician.md`).
- **No accuracy evaluation exists** for cry analysis or for nap/feed predictions —
  no labelled dataset, no test harness, no measured error.
- **Predictions are deterministic heuristics** (`NextEventBand`, `feedCoach.ts`,
  sleep coach — pure local math, no LLM call), so "AI Coach" misdescribes them.
- **"AI pediatrician"** implies an AI is a licensed clinician — the strongest
  implied-medical-advice claim on the surface, and at odds with our own
  "not medical advice" disclaimers.

**Risk level:** High → **resolved for the copy.** Billing-side exposure remains open;
see the outstanding list below.

**Claims changed (old → new, and why):**

| Surface | Old | New | Why |
|---|---|---|---|
| Upgrade subhead | "Predictive insights from your real data. Vetted by pediatricians. Cancel anytime." | "Predictions that learn from your own logs. Questions ready for every checkup. Try it free for 7 days." | No pediatrician review exists. "Cancel anytime" promises a cancel flow that does not exist yet. |
| Upgrade perk | "Predictive AI Coach — Forecasts naps, fussiness, growth windows" | "Nap & feed predictions — Next nap and feed, learned from your own logs." | Predictions are heuristics, not AI; the product does not forecast fussiness or growth windows. |
| Upgrade perk | "AI pediatrician visit prep — Questions drafted from your baby's real data, every visit" | "Checkup question prep — Questions for your pediatrician, drafted from your baby's real sleep, feeding, and growth logs." | "AI pediatrician" implies an AI clinician. |
| Upgrade perk | "Cry & sound analysis — Hungry vs tired vs uncomfortable" | "Cry clues — On-device hints: could be hunger, tiredness, or discomfort." | Categorical "X vs Y" framing implies a classification we have not validated; hedged to hints. On-device is accurate (`cryFeatures.ts`, no network). |
| Upgrade perk | "Growth analytics + PDF reports — WHO percentiles, trend flags, doctor-ready" | "…— WHO growth percentiles (birth–2 yrs), growth trends, PDFs to share at checkups." | No "trend flag" feature exists; "doctor-ready" implies clinical fitness. The age range matches the WHO 0–24-month tables in `growthPercentiles.ts`. |
| Upgrade yearly badge | "SAVE 50%" | "SAVE 49%" | $59.99 vs 12 × $9.99 = $119.88 is a 49.96% saving; a rounded-up savings claim overstates it. |
| Upgrade footer | "No charge today · Reminder before billing · Cancel in Settings" | "No charge today" | No trial-ending reminder email and no in-app cancel flow exist yet. Restore both phrases when they ship. |
| UpgradeSheet `predictions` | "Predictive scheduling from your real data — accurate to within ~15 min after a week of logs." | "Your baby's next nap and feed, estimated from your own logs. The more you log, the sharper it gets." | No measured error; "~15 min" is an unsubstantiated accuracy claim. |
| UpgradeSheet `cry-analysis` | "…flags hunger vs tired vs discomfort with 87% accuracy." | "Hints from the sound of your baby's cry — could be hunger, tiredness, or discomfort. You know your baby best." | "87% accuracy" has no evaluation behind it. Neutral "your baby" because the string is static and cannot know the child's gender. |
| UpgradeSheet `growth-analytics` | "Trend flags, projections, and pediatrician-ready PDFs." | "WHO growth percentiles (birth–2 yrs), growth trends, and PDFs to share at checkups." | No trend-flag or projection feature exists; aligned to the Upgrade row. |
| UpgradeSheet `expert-library` | "Pediatrician-vetted answers." | "Guides for the questions you actually have." (sub: "Sleep, feeding, and milestones — searchable, ad-free.") | No pediatrician review exists. |
| UpgradeSheet `exports` | "Doctor-ready in one tap." | "Checkup-ready in one tap." | "Doctor-ready" implies clinical fitness. |
| UpgradeSheet perks | "Daily AI briefings & predictions" / "Cry & sound analysis" | "Daily AI briefings + nap & feed predictions" / "Cry clues" | Stops predictions reading as AI; matches the Upgrade page names. |
| UpgradeSheet footer | "No charge today · Cancel anytime · … included" | "No charge today · … included" | No cancel flow exists yet. |
| Onboarding speech preview | "…from first words to sentences, with SLP-backed context." | "…from first words to sentences." | No speech-language pathologist has reviewed any content. |
| Onboarding step-7 feature list | "Speech-Language Pathologist advisor" | "Speech and language insights (AI)" | Implies an AI is a licensed SLP — the same problem as "AI pediatrician". |

**`src/data/signLibrary.ts` "SLP-vetted":** checked. It appears only in code comments
(file header and the `howTo` field's doc comment) and is **not user-visible**, so no
copy change was needed. The comments do describe a review that did not happen, so they
should not be cited as evidence of one.

**Outstanding before paid checkout ships:**
1. **Auto-renewal disclosure directly above the CTA** — price, billing interval,
   that it renews until cancelled, and how to cancel, clear and conspicuous before
   billing info is collected (ROSCA, 15 U.S.C. § 8403; Cal. Bus. & Prof. Code
   §§ 17600–17606, including the affirmative-consent and acknowledgement rules).
2. **Terms of Service subscriptions section** — `TermsPage.tsx` has none. It needs
   pricing, trial-to-paid conversion, renewal, cancellation, and refund terms.
3. **Trial-ending reminder email** before the first charge (Cal. B&P § 17602(a)(3)
   for trials; also the promise the old footer made).
4. **In-app cancel / manage-subscription flow** — California requires online
   cancellation for subscriptions bought online (§ 17602(d)). Once it exists,
   "Cancel anytime" can come back.
5. **In-product cry confidence:** `CryAnalyzer.tsx` shows "About {pct}% confident".
   The number is a heuristic score from the rule-based `classify()`
   (`cryFeatures.ts`), capped at 0.85, not a calibrated probability. Reword it
   (e.g. "Strong / Some / Weak match") before any cry marketing leans on it.
6. **Recommend adding "paid billing goes live" to the outside-counsel trigger list**
   (alongside fund-raise, EU/UK launch, EHR integration, and material breach).
   Automatic-renewal law is state-by-state and enforcement-heavy.

**Also noted (not changed in this pass):** some paywall headlines still use "she/her"
in static strings ("Know when she'll need her next nap.", "What is she trying to
tell you?", "tuned to her age"). These are not substantiation issues. They are a
gender-assumption copy fix for a follow-up.

**Code refs:** branch `claude/paywall-claims-legal-fix`.

**QA follow-up, same day:** the `PREMIUM_FEATURES` labels shown in paywall footers
and PremiumGate cards were aligned with the new perk names: "AI Coach insights" →
"Daily AI briefings", "Predictive next-event" → "Nap & feed predictions", "Cry &
sound analysis" → "Cry clues", "Expert content library" → "Guides library". The
`ai-insights` hook sub claimed "analyzes the last 14 days", but `briefing` uses a
48-hour window and `weekly-insights` uses 7 days. It now reads "reads your recent
logs". The draft billing launch kit (auto-renewal disclosure, Terms § 14, emails,
checklist) is saved at `docs/billing-launch-kit.md`.
---

## 2026-09-30 — Finance Account Finder: old Finance tab replaced; new per-child finance data, Finance reminders, sponsored "Open with" links

**Scope:** `src/lib/accountOptions.ts` (all account copy + 2026 figures), `src/lib/accountFinder.ts` (rule), `src/components/financial/AccountFinder.tsx`, `src/components/financial/AccountCard.tsx` (sponsor CTA + "Ad" label + disclosure), `src/components/records/FinancialTab.tsx` (Trump highlight), `supabase/functions/check-notifications/index.ts` (`finance_trump_claim`, `finance_529_newborn`, `finance_529_birthday`), `supabase/migrations/20260930000000_finance_account_finder.sql` + `20260930020000_finance_sponsors_no_trump.sql`, `src/pages/PrivacyPage.tsx` §§ 2, 3, 6, `src/pages/TermsPage.tsx` § 4, `src/pages/FAQPage.tsx`, `src/components/CoppaDirectNotice.tsx`, `src/pages/dashboard/ProfilePage.tsx` (export). Spec: `specs/001-finance-account-finder/` (T020/T021).
**Trigger:** Founder decision (2026-09-30) to replace the Finance tab with a two-question account-type finder. The change adds per-child finance data, a mutable "Finance" reminder category sent to all owners of eligible children, and first-party sponsored "Open with [Firm]" buttons per account type. Legacy finance tables are left in place and no longer read (no data deleted).

**Data added (per child, owner + active co-parent only, RLS keyed on child_id, ON DELETE CASCADE from children):**
- `child_finance_finder`: goal (education / anything / not_sure), family_contributes (bool), updated_by, updated_at.
- `child_account_status`: account_key, opened_at, marked_by. A `trump` row implies U.S. citizenship + SSN (CPRA sensitive-PI inference): used only to suppress the matching reminder; never exported to analytics, sponsors, or AI.
- No SSN, account number, balance, or income is collected (FR-022). `finance_account_sponsors` holds no user or child data.

**Risk levels surfaced:**
- P0: Sponsored CTA rendered inside finder result cards (child-DOB-driven placement), contradicting the direct notice ("not … for advertising") and the 2026-07-04 rule excluding sponsors from editorial recommendations; it also couples a personalized account-type suggestion to a paid firm (Advisers Act § 202(a)(11) / *Lowe*). Resolved: sponsors suppressed on recommendation cards; sponsors appear only in the static account list, identical for every parent.
- P0: Sponsor-supplied `disclosure` replaced the default ad disclosure (16 CFR § 255.5). Resolved: default disclosure always renders; sponsor text is appended.
- P0: Sponsors allowed on the Trump Account card (free government deposit; FTC § 5 / Impersonation Rule, 16 CFR Part 461). Resolved: UI guard + `CHECK (account_key <> 'trump')`; copy now states no paid firm is needed to claim.
- P0: 529 copy said $95,000 five-year gift election needs no gift-tax paperwork (it requires Form 709). Resolved: corrected.
- P0: New finance data missing from Privacy § 2, the COPPA direct notice, and Export My Data. Resolved: § 2 bullet, direct-notice enumeration, and export of both tables added.
- P1: Trump "why"/highlight/reminder omitted the U.S.-citizen condition. Resolved: "may qualify" plus the U.S.-citizen condition in all three (why text, list-card highlight, `finance_trump_claim` reminder).
- P1: Finder framing ("Find the right accounts" / "Open these accounts") read as personalized advice. Resolved: "Accounts to look into", on-screen basis ("based only on birthday and your two answers — not your income, taxes or state"), "Educational, not financial or tax advice" moved above the cards. Spec copy updated to match.
- P1: 529 "strongest tax break" superlative and unconditioned $35,000 Roth rollover. Resolved: softened; conditions stated.
- P1: 529 "How to open" pointed at a commercial site (savingforcollege.com) despite the non-commercial rule. Resolved: College Savings Plans Network.
- P1: HYSA "Safe" + unqualified FDIC line next to potential fintech sponsors (12 CFR Part 328 subpart B). Resolved: "insured" + bank-only caveat.
- P1: Privacy § 6 / Terms § 4 updated: sponsors never in finder results, never targeted with child data, cannot change suggestions; compensation is flat-fee or per-click only, never per account opened or amount invested. Terms § 4 adds account-finder scope paragraph. Treated as clarifying, non-material under Terms § 10 (see Outstanding).
- P2: Reminder copy de-claimed ("easy", "popular", "future"). In-app only; CAN-SPAM analysis required before any email channel.
- P2: UGMA transfer age (up to 25 in some states), Coverdell "most families", Trump "Contributions open July 4, 2026" tense, Trump employer cap is per employee, FAQ additions ("Does Grace Flare give financial advice?", "Why are there ads in Finance?"), partner-role FAQ line.
- P2: `marked_by` / `updated_by` retain a deleted co-parent's UUID: accepted as de minimis — opaque UUID only, no FK, not exported.
- Accepted: ad hidden once an account is marked opened (child data suppresses, never selects, an ad). `rel="noopener noreferrer sponsored"`, verbatim `cta_url`, no identifiers appended (FR-016) verified.
- Source verification: every figure checked against IRS / Treasury / FDIC / Savingforcollege secondary sources on 2026-09-30; irs.gov, trumpaccounts.gov and fdic.gov were blocked by the build environment's proxy, so URLs were confirmed via search index, not loaded.

**SubprocessorsPage.tsx:** unchanged. Sponsors receive no data and are not subprocessors (same position as 2026-06-20).

**Code refs:** branch `feature/finance-account-finder` (PR #244).

**Outstanding:**
- OUTSIDE-COUNSEL GATE (carried from 2026-06-20, still open): no `finance_account_sponsors` row may be set `is_active = true` until securities counsel confirms (a) adviser / broker / Marketing Rule promoter / MSRB G-21 position for the finder + paid placement, (b) flat-fee / CPC-only contract terms, (c) sponsor addendum warranting compliance-approved copy and landing pages.
- COPPA § 312.5(a)(1): confirm the new finance data + DOB-timed finance reminders are not a material change for previously consented parents. The direct notice is shown once per profile, so existing parents do not see the updated enumeration. If material: 30-day notice under Privacy § 11 and re-acknowledgement.
- Trump Account figures and claim mechanics to be re-verified against Treasury/IRS guidance at each rule change (auto-enrollment proposal pending).
- Pre-existing: Export My Data omits most tracking tables (allergen, milestone, temperature, supplements, activities, signs, etc.). Separate P0 to close the Privacy § 8 portability promise.
- Yearly figures refresh (gift exclusion, IRA limit, Trump contribution indexing) by PR in `accountOptions.ts`.

## 2026-09-30 — SECURITY: admin database functions were callable with the public anon key; locked down

**Reviewer:** in-house (Claude backend + QA passes, founder-approved apply). **Risk level:** High → resolved on live 2026-09-30.

**What was exposed.** On this Supabase project, `pg_default_acl` grants EXECUTE on every new function in `public` directly to `anon` and `authenticated`. That means `REVOKE ... FROM PUBLIC` removes nothing. As a result, three SECURITY DEFINER functions could be called by anyone holding the public anon key, at `POST /rest/v1/rpc/<name>`:
- `_purge_user_data(uuid)`: deletes every row for any user id, then the `auth.users` row. **Any account could be deleted by anyone.** Exposed since `20260507040000_inactive_account_purge.sql`, applied to live as `20260507151347`.
- `purge_inactive_account(uuid)`: a wrapper around the function above. Same exposure.
- `users_with_no_logs_since(timestamptz)`: returns the parent user id, child id and **child first name** for every child with no recent logs. Passing a future timestamp returns every child. Exposed since `20260502010000_reactivation_rpc.sql`.

**Evidence of misuse.** Supabase log retention covers only about 24 hours, 2026-09-29T20:30Z to 2026-09-30T20:29Z. In that window:
- There were no `/rest/v1/rpc/*` requests of any kind.
- There were no mentions of the three functions in PostgREST or Postgres logs.
- There were no user deletions in `auth_audit_logs`.

Anything before that window **cannot be ruled in or out from logs.**

**Fix.** Migration `20260930090000_lock_down_admin_rpcs.sql`, applied to live 2026-09-30:
- REVOKE EXECUTE from PUBLIC, `anon` and `authenticated`, and GRANT to `service_role`.
- The migration asserts the result and fails if any function is still executable.
- Verified on live afterwards with `has_function_privilege`: anon=false, authenticated=false, service_role=true for all three.

Legitimate callers keep working:
- The `inactive-account-purge` and `reactivate-nudge` edge functions use the service-role key.
- `delete_user_account()` is a postgres-owned SECURITY DEFINER function, so its call is checked as the owner.

**Founder / counsel decision needed (not concluded here).** Is this a reportable security incident? Facts relevant to that call:
- Children's names were exposed to unauthenticated callers for about 5 months, with no evidence of access in the one day of retained logs.
- Account deletion was possible for the same period, with no deletions seen in that day.
- Consider it against Privacy § 8 / § 10 commitments, state breach-notification statutes, and COPPA (16 CFR § 312.8, reasonable security).
- CLAUDE.md lists "material breach" as a trigger for outside counsel.
- Recommend counsel review whether the exposure alone, without evidence of access, triggers notice in any state where users live.

**Follow-ups:**
1. **Root cause still in place.** Default privileges keep granting EXECUTE on new public functions to anon and authenticated. Either change `ALTER DEFAULT PRIVILEGES` (this needs explicit grants for client RPCs going forward), or require every SECURITY DEFINER migration to revoke from anon and authenticated explicitly. Added to backend and QA lessons.
2. The Supabase security advisor still flags as ERROR the view `public.family_moments`, which is defined SECURITY DEFINER and so bypasses the querier's RLS. Needs review.
3. `delete_user_account()` is still anon-executable. It is guarded by `auth.uid()`, which is null for anon; confirm it no-ops safely.
4. `can_access_child(uuid, uuid)` has no `auth.uid()` guard. Anyone can ask whether a given user can access a given child. This is fixed in the pending free-partner-seat migration.
5. **Cron jobs failing.** `reactivate-nudge` and `inactive-account-purge` return 401 on every scheduled run, because the Vault service-role key is being rejected. **The 24-month inactive-account purge promised in Privacy § 8 is not running.** Fix is pending.

---

## 2026-09-30 — Export My Data: every user/child table, fail-closed on any read error

**Trigger:** P0 carried from the Finance Account Finder entry above — Export My Data omitted most tracking tables (Privacy § 8 "download a copy of your data"; COPPA 16 CFR § 312.6(a) parent review) and swallowed read errors with an empty `catch {}`, so a failed read silently exported an empty list (Constitution VI).

**Change:** export logic moved from `ProfilePage.tsx` to `src/lib/exportUserData.ts`, with one declarative `EXPORT_TABLES` list (55 tables). Every read checks `{ error }`; if any table fails, nothing downloads and the toast names the data that couldn't be read. Reads page until an empty page so the PostgREST max-rows cap can't truncate a table silently. Existing top-level JSON keys unchanged. File renamed `grace-flare-export-YYYY-MM-DD.json` (was `baby-steps-export-…`).

**Excluded, with reasons:**
- Credentials: `mcp_access_tokens`, `mcp_authorization_grants`, `mcp_clients`; `profiles.vpc_second_token` / `vpc_second_token_expires_at`; `partner_invitations.invite_code`.
- Reference/content (no user data): `allergens`, `speech`, `speech_categories`, `financial_checklist_items`, `finance_account_sponsors`.
- Audit/metering: `rights_requests` (the request log itself), `voice_parse_events` (id + timestamp rate-limit counter).
- `child_account_status.marked_by` / `child_finance_finder.updated_by` stay out, consistent with the 2026-09-30 finance entry.

**Verified 2026-09-30 against live (project ieuznbvvwdvhtirzwkly):** all 55 tables and every explicit select / filter / order column exist. **Outstanding:** `ai_memories` exists on live but has no migration in the repo; a missing table would fail the whole export closed. Export includes rows RLS exposes via partner access (unchanged from before).

**Code refs:** branch `fix/export-and-finance-followups`.

---

## 2026-10-01 — Production catch-up: partner seats require Flare+; partner access ends when Flare+ lapses

**Reviewer:** in-house (Claude pass, founder-approved "fix the call outs" in session). **Risk level:** Medium (partner/caregiver access to child data).

**What went live:** migrations `20260828100000_partner_seats_flare_plus`, `20260829000000_speech_journal_child_pivot_rls` and `20260830000000_child_tracking_schedule` had been merged to `main` in August but never applied to production. They were applied on 2026-09-30/10-01 after a destructiveness check. Effects:
- Inviting a partner requires an active Flare+ subscription, and an existing partner's read access stops automatically if the owner's Flare+ lapses (`has_partner_access`, `partner_can_write`, `can_access_child` check `owner_has_plus`). At apply time production had one active partner, whose owner is on Flare+, so no one lost access.
- `speech_journal` RLS moved from one `FOR ALL` policy to four per-command policies keyed on the child. One row on live; no one was locked out.
- `children.day_start_time` / `night_start_time` added; tracking-schedule saves, which had been failing in production, now work.

**Security fix:** the seat helpers (`owner_has_plus`, `partner_seat_limit`, `partner_seats_used`) were executable by `anon` and `authenticated` because Supabase's default privileges grant client roles directly. Any caller could have checked a stranger's subscription status. `20260830010000_partner_seat_helpers_revoke_client_roles.sql` revokes those grants (service_role keeps `owner_has_plus`). Applied to live and verified.

**Outstanding:**
- `can_write_child` was not updated with the Flare+ check, so a partner of a lapsed owner loses read access but child-scoped write policies may still allow inserts/updates. Founder decision pending; fix belongs in a follow-up migration.
- Partner-facing copy (Terms, FAQ, partner invite screens) should say that partner access depends on the owner's Flare+ subscription. Not yet updated.
- Orphan edge functions `parse-voice-log`, `detect-milestone`, `next-step-peek` are still ACTIVE on live despite retirement (Constitution II requires undeploying them).

## 2026-10-02 — Partner write access now also ends when the owner's Flare+ lapses

**Reviewer:** in-house (Claude pass + QA agent, founder-approved in session). **Risk level:** Low. Closes the first "Outstanding" item of the 2026-10-01 partner-seats entry.

**What changed:** `can_write_child` now requires `owner_has_plus(owner)` for coparent/caregiver writes, matching `can_access_child`. Before, a partner of a lapsed owner lost read access but could still insert, update and delete that child's logs through the 54 RLS write policies. The owner's own write access is unchanged and never depends on Flare+. Applied to live 2026-10-02 (`20261001000000_can_write_child_requires_owner_plus.sql`) and verified; 0 users affected at apply time.

**Follow-up found in review (not fixed here):** `weight_logs` is the only one of the 18 child-log tables whose INSERT policy omits `AND parent_id = auth.uid()`, so a partner could insert a row stamped with another user's `parent_id`.

**Still outstanding from 2026-10-01:** partner-facing copy (Terms, FAQ, invite screens) should say partner access depends on the owner's Flare+; delete the three retired edge functions.

---

## 2026-10-02 — Scheduled jobs restored (inactive-account purge, notifications, reactivation nudge)

**Reviewer:** in-house (Claude pass; founder performed the secret rotation). **Risk level:** High while open (a Privacy § 8 promise was not being kept); resolved.

**What happened:** the Vault secret `app_service_role_key`, which the three pg_cron jobs use to call their edge functions, had been stored on 2026-05-07 and was no longer valid. Every scheduled call returned HTTP 401 "Invalid API key". The last notification created by a scheduled job is dated 2026-06-10, so the jobs were failing from about June 2026 until 2026-10-02:
- `inactive-account-purge-daily`: the 24-month inactive-account warning and purge promised in Privacy § 8 did not run.
- `check-notifications-every-3h`: no in-app reminders, briefings, or (once deployed) finance reminders were created.
- `reactivate-nudge-3x-daily`: no welcome-back notes.

**Fix:** the founder replaced `app_service_role_key` in Supabase Vault with the current service-role key on 2026-10-02 23:09 UTC. Verified at the 2026-10-03 00:00 UTC run: both cron HTTP calls returned 200 (reactivate-nudge inserted 1 row; check-notifications processed normally, 7 rows held by quiet hours). `check-notifications` v28 (finance reminders, Flare+ partner gate, quiet hours/daily cap) was deployed to production on 2026-10-02.

**Impact on the purge promise:** during the outage no account reached the 24-month inactivity threshold, because the oldest account on production was created 2026-04-24 (4 accounts total); no purge was missed. The purge job resumes at its next 02:30 UTC run.

**Outstanding:**
- Add monitoring so a failing cron job is noticed in days, not months (e.g. alert on any non-2xx in `net._http_response`).
- Record in the deploy runbook that rotating Supabase API keys requires updating `app_service_role_key` in Vault.

## 2026-10-03 — Retired AI functions deleted from production; all functions now deployed from CI

**Reviewer:** in-house (Claude pass, founder-approved in session). **Risk level:** closes the P1 opened 2026-09-30.

**What happened:**
- Deploy run `37078010264` (2026-10-02, from #258) deployed every function in `supabase/functions/` for the first time. `visit-prep-questions` and `send-visit-reminder-email` are now live (Visit Prep and visit reminder emails work in production). `check-notifications`, `extract-memory`, `generate-speech-class`, `generate-activity-plan` and `send-vpc-email` now run `main`'s code. `verify_jwt` on every function matches `supabase/config.toml`.
- Deploy run `37081200816` (2026-10-03, from #259) ran with `--prune` and **deleted `detect-milestone`, `parse-voice-log` and `next-step-peek`**. Verified with live `list_edge_functions`: production now runs exactly the 14 functions in the repo. The undisclosed child-data flows to Anthropic through those endpoints have ended.

**Closes:** the "delete the deployed function" follow-ups in the 2026-06-21, 2026-08-28 and 2026-09-07 entries, and both outstanding items in the 2026-09-30 production-audit entry.

**Process change:** `deploy-functions.yml` now prunes on every deploy, so retiring a function means deleting its folder in the same PR as the disclosure update. Hand-deploying is documented as off-limits in `supabase/functions/README.md`.

**Still open:** partner-facing copy saying partner access depends on the owner's Flare+ (2026-10-01 entry); `weight_logs` INSERT policy missing `parent_id = auth.uid()` (2026-10-02 entry); `chat` still accepts free-form `messages[]` (2026-08-28 P1).

## 2026-10-05 — Corrections: weight_logs finding withdrawn; can_write_child migration order fixed

**Reviewer:** in-house (Claude pass, founder session). **Risk level:** Low.

- **`weight_logs` INSERT finding withdrawn.** The 2026-10-02 entry said `weight_logs` was the only child-log table whose INSERT policy omits `parent_id = auth.uid()`, so a partner could insert a row stamped with another user's `parent_id`. That is wrong: `weight_logs` has **no `parent_id` column** (columns verified live 2026-10-05: id, child_id, weight_oz, logged_at, is_pediatrician_visit, notes, created_at, length_cm, head_circumference_cm). Its INSERT check, `can_write_child(auth.uid(), child_id)`, is complete. No change needed.
- **2026-10-02 entry superseded on the write rule.** That entry's migration (`20261001000000_can_write_child_requires_owner_plus.sql`) gated partner writes on `owner_has_plus()` alone. The founder-approved model from 2026-09-30 (free = 1 seat, Flare+ = 2, the longest-standing partner keeps access on lapse; `20260930100000_free_partner_seat.sql`) was applied to live afterwards and is what live runs. But by filename the 2026-10-01 file sorts last, so a replay of the repo migrations would have restored the Flare+-only rule and cut off a free account's one entitled partner. `20261005000000_can_write_child_entitlement_reassert.sql` re-states the entitlement version at the end of the chain. Applied to live 2026-10-05; no behavior change there.

---

## 2026-10-05 — Partner-facing copy matches the free 1 / Flare+ 2 seat model; Terms gain a shared-access clause

**Reviewer:** in-house (legal agent pre-review + QA agent, founder-approved in session). **Risk level:** closes the 2026-10-01 "partner-facing copy" item.

**Why:** the 2026-09-30 model (free plan 1 additional person, Flare+ 2, earliest-joined partner keeps access on lapse) was live in the database, but the app still treated the free plan as 0 seats: free owners could not invite, onboarding pushed an upgrade, and the lapse banner said all shared access was on hold. The invitee screen and FAQ said nothing about plan dependence, and the Terms said nothing about shared access.

**What changed:**
- **Terms § 5** (Last reviewed → 2026-10-05): new "Shared access" paragraph: plan-dependent seat count, hold on lapse, owner can pause/remove anyone, invitee access ends if removed or the record/account is deleted, owner responsible for whom they invite.
- **AcceptInvite (invitee notice, before the consent checkbox):** plan dependence, hold on lapse ("doesn't delete anything"), owner can pause/remove at any time, deletion of the child record or account ends access and deletes data. "Co-controller" replaced with "see (and, depending on your role, log)". Body text raised to 12px.
- **FAQ:** same model; deleting a child or account deletes that data for everyone.
- **Partner Management / onboarding:** free seat usable; "On hold" badge on partners beyond the free seat; banner CTA "Get Flare+" (covers owners who never subscribed); teaser no longer pitches pausing as a Flare+ perk and offers "remove someone" as an alternative.
- **Errors:** the legacy FLARE_PLUS_REQUIRED copy no longer implies upgrading fixes it; invitees hitting a full account are told to ask the inviter, not to upgrade.

**Redlines rejected:** none. An absolute "nothing is deleted" promise from the first draft was removed before ship.

**Open (founder/counsel):**
1. "Try free for 7 days" still appears in the Flare+ teaser while the pre-checkout ROSCA / Cal. B&P § 17602 items (auto-renewal disclosure, Terms subscriptions section, trial reminder, cancel flow) are open.
2. Partners are not notified when they are paused, removed or put on hold.
3. Verify that deleting a child also deletes entries a co-parent logged for that child (policy says yes).

---

## 2026-10-03 — Baby Signs v2 (PR-C): `child_sign_practice` practice-day data + direct-notice enumeration

**Reviewer:** in-house (Claude `legal` pre-review of Baby Signs v2 PR-C, spec `specs/001-baby-signs-v2`, task T040). **Risk level:** Low (new parent-entered child-data field inside an existing consented category; no new egress, no new subprocessor).

**What changed:**
- New table `public.child_sign_practice` (migration `20261003000000_child_sign_practice.sql`): one row per (child, curated sign slug, tracking day) recording that a parent or caregiver modeled that sign with the child that day. Columns: `child_id`, `parent_id` (the child's owner), `sign_slug`, `practiced_on` (date), `created_at`. `UNIQUE (child_id, sign_slug, practiced_on)`; insert = tick, delete = un-tick; no UPDATE policy.
- Catch-up from PR-B, not logged at the time: `child_signs.focus_since` (migration `20260930000000_child_signs_focus.sql`), a nullable date marking up to 3 "focus" signs per child. Same bounded-slug posture as v1.
- `CoppaDirectNotice.tsx` "What we collect" now reads "sign-language signs you choose to focus on or mark as introduced or used, the days you mark a sign as modeled". "Modeled" matches the in-app control ("Modeled today").
- `PrivacyPage.tsx` § 2 "Tracking data" extended to name play activities (pre-existing gap since 2026-07-19), Baby Signs focus/status, and practice days, with a plain statement that Baby Signs stores no notes or media. "Last reviewed" date updated.
- `FAQPage.tsx` "What data does Grace Flare store?" updated to mention play activities and Baby Signs progress (best-practice, not required).
- `src/lib/exportUserData.ts` `EXPORT_TABLES` gains `child_sign_practice`, so Export My Data (Privacy § 8; 16 CFR § 312.6(a)) stays complete.

**Data minimization (COPPA 16 CFR § 312.7; spec FR-019):** the only child-specific values are which sign from the static library (`src/data/signLibrary.ts`) and which day. No free text, notes, photos, audio, or video; the table comment says "Do NOT widen to free text". No streak, consecutive-day, or missed-day value is computed or stored (FR-016); the UI shows only a positive weekly total, hidden at zero. `child_sign_practice.sign_slug` is also bounded at the DB by CHECK `child_sign_practice_slug_format` (`^[a-z][a-z0-9-]{0,39}$`), so the column cannot carry free text. One row per sign per day caps volume. There is no FK to `child_signs`, so practice history survives a cleared status (FR-029). This is a deliberate retention-of-history choice and stays within the account-lifetime retention in Privacy § 9.

**RLS / owner binding:** PR-B closed a v1 cross-tenant write hole in `child_signs`. The old INSERT/UPDATE check (`auth.uid() = parent_id OR partner_can_write(parent_id)`) let any signed-in user stamp their own uid as `parent_id` on another family's `child_id`. Fixed by migration `20260930010000_child_signs_rls_bind_child.sql` (applied to live 2026-10-01; verified with role-switched tests: stranger rejected both ways). `child_sign_practice` ships with the same binding from day one: SELECT `auth.uid() = parent_id OR has_partner_access(auth.uid(), parent_id)`; INSERT `partner_can_write(parent_id) AND EXISTS (children c WHERE c.id = child_id AND c.parent_id = parent_id)`; DELETE `partner_can_write(parent_id)`; no UPDATE policy. Partner access follows the existing partner-seat entitlement rules (free = 1 seat, Flare+ = 2; see the 2026-10-05 correction entry). Viewers can read but not tick (FR-018), enforced in RLS, not only in the UI.

**Retention / deletion:** same as other tracking logs. Kept for the account's lifetime; deleted when the child is deleted (`child_id ON DELETE CASCADE`) or the account is deleted (`parent_id ON DELETE CASCADE` from `auth.users`, reached by `delete_user_account()` / `_purge_user_data()`). No purge-function edit needed. Covered by Privacy § 9 (7-day primary-record deletion, ≤30-day backup rotation, 24-month inactivity purge). No Storage objects.

**AI processing:** none in PR-C. No edge function reads `child_sign_practice`; Privacy § 4, `/subprocessors`, and the FAQ third-party answer are unchanged. PR-D's weekly coach (`generate-sign-plan`) will send per-sign practice-day **counts** to Anthropic; that disclosure (Privacy § 4, FAQ, notice "How we use it", this log) must ship in the PR-D PR.

**Analysis:** additive Flare+ feature, parent-entered, bounded values, no new subprocessor or egress, disclosure ships with the feature. Non-material change under 16 CFR § 312.5(a)(1); no renewed VPC (reasoning per the 2026-07-19 Activities and 2026-08-28 Baby Signs entries).

**Code refs:** PR-C (Baby Signs v2), #264, merged as `e3d0a04` (2026-10-06). `child_sign_practice` applied to live 2026-10-06.

**Follow-ups:**
1. `child_signs.sign_slug` is still unconstrained `text`, so for that table the "no free text" promise is enforced only by the client. Add a CHECK matching `child_sign_practice_slug_format` (slug-format regex with a length cap) so the minimization claim holds server-side for both tables. P2.
2. Privacy § 2 and the direct notice still omit Word Journal words and growth/weight records (mentioned only in § 4). Reconcile both lists against `EXPORT_TABLES`. P1.
3. ~~Inherited: `inactive-account-purge` cron returning 401.~~ Resolved 2026-10-02 (see "Scheduled jobs restored" entry); the 24-month purge now covers this table via the `auth.users` cascade.
4. CLAUDE.md "Legal Review" still refers to retention as "PrivacyPage § 8"; the live page numbers it § 9. Fix references.
5. PR-D: disclosure for practice-day counts to Anthropic, plus `sign_plans` in `EXPORT_TABLES`.

## 2026-10-06 — `chat` narrowed; free-trial disclosures; partner notifications; child-deletion audit

**Reviewer:** in-house (Claude pass, founder decisions in session). **Risk level:** closes the 2026-08-28 P1 and the three open items from the 2026-10-05 entry, with the follow-ups listed below.

**Founder decisions (2026-10-06):** (a) narrow `chat` now, accepting that older iOS builds lose the Word Journal insight until updated; keep "Try free for 7 days" and add the disclosures; notify partners on pause / restore / remove / hold; verify and fix child-deletion cascade.

**1. `chat` edge function (2026-08-28 P1 — closed).** Accepts only `{ childId }`. The prompt is built server-side from the child's Word Journal, read through the caller's RLS client (word count, last-7-days count, weekly rate, the 30 most recent words capped at 40 chars each, age benchmark). No client text reaches the model as instructions; no tools; no memory read or `extract-memory` write (it no longer runs after `chat`). A legacy `messages[]` body gets 400 `update_required`. Free quota (10/UTC day) now counts `public.ai_insight_usage` (migration `20261006000000`); the old count read `chat_messages`, which nothing writes, so it never fired. Data sent to Anthropic shrinks to: child first name, age in months, logged words and counts. Privacy § 4 already covers this; no copy change.

**2. Free trial (ROSCA, 15 U.S.C. § 8403; Cal. B&P § 17602).** Finding: the "Start 7-day free trial" button is not wired to any checkout (`Upgrade.tsx` TODO), so nobody can be charged today. Added now so they ship with checkout: (i) auto-renewal disclosure next to the trial button on `/upgrade` and in the upgrade sheet: price, auto-renewal until cancelled, cancel before the trial ends to avoid the charge; (ii) **Terms § 5 "Flare+ subscriptions and free trials"** (Last reviewed → 2026-10-06): price, trial, automatic renewal in bold, cancel anytime in the same place you subscribed, no partial refunds unless required by law, Apple handles App Store billing and refunds, 30 days' notice of price changes. Adding this clause is not a § 10 material change for existing users: no one has paid.
**Before checkout ships (blocking):** affirmative consent to the renewal terms at purchase; an acknowledgement (email/receipt) with the renewal terms and how to cancel; an online cancellation path (App Store covers iOS; web needs its own). No trial reminder is required by § 17602 for a 7-day trial (the reminder rule applies to trials over 31 days); worth sending anyway.

**3. Partner notifications.** Migration `20261006020000`: in-app notification (bell, type `partner_access`) when the owner pauses, restores or removes a partner, and when the owner's Flare+ ends or restarts and that puts the second seat on hold or brings it back; also when removing someone moves a held partner up into a seat. A restore that is still past the free seat says "on hold", not "back on". Account purges send nothing (no trigger on subscription DELETE). Copy says nothing was deleted on pause/hold, and that removal ends access to the child's records. No email (Resend secrets not yet set).

**4. Child deletion (verified on live, 2026-10-06).** 45 tables reference `children`; 43 cascade, so entries a co-parent or caregiver logged are deleted with the child. Three gaps, fixed in migration `20261006010000`: `parent_financial_checklist` and `pediatrician_exports` had NO ACTION foreign keys (deleting a child with such a row would fail outright); `custom_milestones` had no foreign key (rows would orphan). Live data at audit: no affected rows, 0 orphans. FAQ/AcceptInvite claims ("deleting a child deletes that data for everyone") are now accurate.

---

## 2026-10-06 — Baby Signs v2 (PR-D): `generate-sign-plan` weekly AI sign plan (eighth Anthropic edge function) + `sign_plans` table

**Reviewer:** in-house (Claude `legal` pre-review of Baby Signs v2 PR-D, spec `specs/001-baby-signs-v2`, task T053); disclosure wording approved by the founder 2026-10-06. **Risk level:** Low (new Anthropic data flow inside an existing processor, purpose, and consent; less data than any other AI feature; disclosure ships in the same PR).

**What changed:**
- New edge function `supabase/functions/generate-sign-plan/` (the eighth that calls Anthropic: briefing, weekly-insights, chat, extract-memory, generate-speech-class, visit-prep-questions, generate-activity-plan, generate-sign-plan). Flare+ only (server-side `subscriptions` check, 403 `premium_required`), tap-triggered, one plan per child per week (409 checked BEFORE the paid Anthropic call; any stored week on or after the requested week blocks a new call). `slp` persona + `SIGN_PLAN_INSTRUCTION`; model `claude-sonnet-4-6`.
- New table `public.sign_plans` (migration `20261006030000_sign_plans.sql`): one current row per child (`UNIQUE child_id`), upserted weekly by the function using the caller's JWT so RLS is the write gate. `plan` jsonb is the sanitized SignPlan (intro / focus / stuck), built from library slugs; no parent free text.
- Disclosures: Privacy § 2 (Baby Signs sentence corrected; new "AI plans (Flare+)" bullet, also closing the never-listed Speech Class / Weekly Play Plan plan tables), Privacy § 4 (feature list + Baby Signs data clause), Privacy "Last reviewed" → October 6, 2026; `/subprocessors` Anthropic purpose + dataCategories (Baby Signs added; Weekly Play Plan added, a gap since 2026-07-19), "Last reviewed" → October 6, 2026; FAQ third-party answer and stored-data answer; CoppaDirectNotice "How we use it" names weekly plans (best practice).

**Data sent to Anthropic (verified against code, not spec — `buildUserText`):** corrected age in months; for each of the 20 curated library slugs: status (introduced / emerging / signing / not started), whether it is a focus sign and days in focus, days modeled in the last 28 (omitted when zero), and a server-derived STALLED flag (focus ≥ 14 days, still "introduced", ≥ 1 practice day). Not sent: child id, user id, name, DOB, gender, interests, temperament, journal words, notes, any free text. The request is allowlist-rebuilt, slugs are checked against `_shared/signSlugs.ts`, body capped at 16 KB and never logged.

**Data minimization (16 CFR § 312.7; FR-021, research R7):** smallest payload of any AI feature (the only one without the child's first name). Inputs are bounded enums/integers over a fixed 20-slug library. Output sanitized: unknown slugs, extra fields, over-length and off-tone strings dropped; 0 usable focus signs → 422 with nothing stored.

**Retention / deletion:** one current plan per child; each weekly plan overwrites the previous one. Kept until the child (`child_id ON DELETE CASCADE`) or account (`parent_id ON DELETE CASCADE` from `auth.users`, reached by `delete_user_account()` / `_purge_user_data()`) is deleted; no purge-function edit. Flare+ lapse deletes nothing (FR-029). No Storage objects. Included in Export My Data (`EXPORT_TABLES` key `signPlans`). Covered by Privacy § 9.

**Subprocessor / DPA coverage:** Anthropic, PBC — not a new subprocessor, so no 30-day notice under Privacy § 5. DPA accepted 2026-05-08 (template eff. 2025-02-24) covers the flow. No-training basis unchanged: DPA § B.2 + Schedule 1 § B.5 purpose limitation, plus Anthropic Commercial Terms / Usage Policy no-training commitment, as cited in Privacy § 4. Abuse-review retention stays as "limited period … per Anthropic's Usage Policy"; no day count added.

**RLS:** SELECT owner or `has_partner_access`; INSERT/UPDATE `partner_can_write(parent_id)` + EXISTS owner binding on `children` (explicit WITH CHECK on UPDATE); DELETE `partner_can_write`. Viewers can read but not generate.

**Analysis:** additive Flare+ feature, same processor and purpose already in the direct notice ("Anthropic for AI", "AI-assisted briefings and insights"), inputs already collected under VPC, less identifying than existing flows, disclosure ships with the feature. Non-material change under 16 CFR § 312.5(a)(1); no renewed VPC (reasoning per 2026-07-19 Activities, 2026-08-28 Baby Signs, 2026-10-03 PR-C entries).

**Code refs:** PR-D (Baby Signs v2), #271 — fill in commit hash at merge.

**Closes:** 2026-10-03 PR-C follow-up 5 (practice-day counts disclosed to Anthropic in Privacy § 4 / `/subprocessors` / FAQ; `sign_plans` in `EXPORT_TABLES`).

**Follow-ups:**
1. Flare+ is checked on the caller, not the child's owner (same as every Flare+ feature today). Founder decision 2026-10-06: ship PR-D caller-based; Flare+ should become family-wide (one subscription covers the family's partners) — tracked as its own initiative in `tasks/backlog.md`. When it ships, revisit the Privacy § 4 "any parent or caregiver with edit access" sentence. P1.
2. Parse-failure logs write the first 300 chars of model output and of Anthropic error bodies to Supabase function logs. Content is slugs + generic coaching copy, no identifiers, but it is child-derived. Consider logging length + error class only. P2.
3. `/subprocessors` "Briefings / weekly insights" line omits interests, temperament, and AI-memory notes that Privacy § 4 lists. Reconcile. P1.
4. Outside counsel (when commissioned): (a) non-material change under § 312.5(a)(1) for a new AI feature on already-consented data to an already-disclosed processor; (b) whether "then deleted" is accurate for Anthropic content flagged for safety review; (c) whether a partner-triggered AI flow is within the owner's original VPC.
5. Carry-over: PR-C follow-ups 1, 2, 4 still open.

---

## 2026-10-07 — "What Grace Flare remembers": per-note list removed; AI-memory extraction narrowed and capped at 20

**Reviewer:** in-house (Claude `legal` pre-review; founder product decision 2026-10-07). **Risk level:** Low–Medium (narrows collection; removes in-app per-note edit that the signed direct notice promised; review and delete remain).

**What changed:**
- `ChildContextPage.tsx` no longer lists individual `child_memories` notes; per-note view, edit, pin, delete and manual add removed. "Forget everything" (delete all notes for the active child) stays and is always visible; success toast added. Stale "Next Steps" copy (retired 2026-09-07) removed.
- `extract-memory`: prompt narrowed to likes/soothing, temperament, routines in words, goals, family/care context. Forbids log statistics, norm/baseline comparisons, logging-behavior comments, diagnostic or health judgments, single-day/week trends. `concern` no longer accepted from the extractor. Max 3 notes per run, 200 chars each. Code-side `looksLikeLogStatistic` filter. After an insert, unpinned auto-extracted rows beyond the newest 20 per child are deleted (user-session client; DELETE RLS is `can_access_child`).
- `_shared/memory.ts` `loadMemoryContext`: loads 20 notes (was 50) into briefing / weekly-insights / visit-prep prompts.
- Disclosures: Privacy § 2 AI-memory bullet rewritten (scope, sleep-plan summary note, legacy manual notes, "only the 20 most recent are used", export / Forget everything / child or account deletion / rights request; removes the nonexistent "Profile → About your child" path). Privacy § 8 Correction routes per-note correction to `/rights-request`. `CoppaDirectNotice.tsx` "review, edit, and delete" → "see in Export My Data and clear at any time". `/subprocessors` briefings line now names interests, temperament and up to 20 AI-memory notes (closes 2026-10-06 follow-up 3). Privacy + Subprocessors "Last reviewed" → October 7, 2026; Effective dates unchanged.

**Parental rights (16 CFR § 312.6(a)):** review = Export My Data or rights request; delete = Forget everything, child/account deletion, or rights request; refuse further collection = child/account deletion or coppa@ email (unchanged from before).

**Analysis:** narrows collection; use and disclosure unchanged (same processor, same three features). Not material under § 312.5(a)(1); no renewed VPC. Loss of in-app per-note edit treated as non-material under Privacy § 11 (review and delete survive; correction on request), per the 2026-08-29 / 2026-09-07 narrowing precedents.

**Known gap:** legacy auto-extracted notes collected under the old prompt (live audit 2026-10-07: 283 rows across 2 children, 267 stat-like) count toward the cap: they stay until the child's next successful extraction, which prunes all but the newest 20 auto-extracted notes (in chunks of 100, looping). Until then, and afterwards for whichever legacy notes are among the newest 20, legacy notes still reach prompts. Under the stricter prompt successful extractions are rare, so a one-time cleanup is still worth deciding on (migration; founder decision).

**Code refs:** fill in PR # and commit hash at merge.

**Follow-ups:**
1. ~~One-time cleanup of legacy stat-like / `concern` auto-extracted notes (migration; founder decision). P0.~~ Done — see 2026-10-08 entry below.
2. Per-child "Stop saving notes" toggle (refuse-further-collection right for this store). P2.
3. Rights-request triage runbook: correct/delete a single `child_memories` row by id. P1.
4. Pre-existing: "Profile → Manage Child Data" (Privacy § 7, CoppaDirectNotice, ChildContextPage) names a control that doesn't exist; point to Export My Data / Delete Account. P1.
5. Outside counsel (when commissioned): whether withdrawing an in-app edit control promised in a signed direct notice needs § 11 30-day notice.

## 2026-10-07 — "Baby Signs" renamed "Sign Language" in user-visible copy

**Reviewer:** in-house (Claude `frontend`, founder-approved rename 2026-10-07). **Risk level:** None/Low (naming change only).

**What changed:**
- The feature formerly called "Baby Signs" is now called "Sign Language" everywhere a user can see it: Privacy § 2 (the "AI plans (Flare+)" and "Tracking data" bullets) and § 4 (feature list and the sign-plan data clause), the FAQ stored-data and third-party answers, the COPPA direct notice "How we use it" line (`CoppaDirectNotice.tsx`, "like Sign Language plans"), and the `/subprocessors` Anthropic purpose and data-categories text. Product surfaces renamed too: Home tile, Signs page heading, Milestones card, Flare+ feature lists, and the Export My Data table labels.
- No other legal wording changed. Privacy / `/subprocessors` "Last reviewed" dates are left as they were.
- Internal identifiers are unchanged: route `/dashboard/signs`, tile id `signs`, premium feature key `baby-signs`, tables `child_signs` / `child_sign_practice` / `sign_plans`, and edge function `generate-sign-plan`.

**Analysis:** this is a pure naming change. No change to the data collected, the purposes, the processors (Anthropic, PBC stays the same with the same per-sign payload and no name), retention, or deletion. It is non-material under 16 CFR § 312.5(a)(1), so no renewed VPC and no 30-day subprocessor notice.

**Follow-ups:**
1. The server-side `generate-sign-plan` prompt still calls it the "Baby Signs plan" internally. The model sees this, but users never do. Rename it when that function is next touched (backend). P3. **Closed 2026-10-08:** prompt now says "Sign Language plan"; payload, model and data sent to Anthropic unchanged.

---

## 2026-10-08 — One-time purge of legacy auto-extracted AI-memory notes

**Reviewer:** in-house (founder decision 2026-10-07, "Yes clean up"). **Risk level:** Low (deletion only; narrows retention; closes the 2026-10-07 Known gap / follow-up 1).

**What changed:** migration `20261007000000_purge_legacy_auto_memories.sql` deletes every `child_memories` row with `source_function IN ('chat','briefing','weekly-insights')` created before `extract-memory` v6 (the narrowed prompt from PR #272) went live at 2026-10-07 09:45:08.301Z. Manual and sleep-triage rows are kept. Pinned rows are included (no UI can unpin any more). Idempotent; applied by the `migrate` job on merge.

**Live impact (read-only audit 2026-10-08 00:11Z):** 283 rows across 2 children (273 briefing, 10 weekly-insights; 0 pinned; 0 manual / sleep-triage; 0 written by the new prompt). All 283 pre-cutoff rows are removed (newer rows, if any, survive). Irreversible except from Supabase backups (≤ 30 days).

**Analysis:** removes data collected under the broader, pre-2026-10-07 extraction scope (including stat-like and `concern` notes), so what is retained now matches Privacy § 2 as rewritten on 2026-10-07. Deletion only — no new collection, use, or disclosure; no Privacy copy change needed; no parent notice required.

**Code refs:** PR #277 — fill in commit hash at merge.

---

## 2026-10-08 — Partner role permissions enforced in the database (view-only, caregiver finance, owner-only child delete)

**Reviewer:** in-house (Claude `backend`; founder-approved target 2026-10-03, task 2c in `docs/handoff-2026-10-05-partners-team.md`). **Risk level:** Medium before the fix (the database did not enforce what the role copy promises); Low after.

**What was wrong (live, read-only audit 2026-10-08):**
- The invite copy (`src/lib/partnerInvite.ts`) promises View-only "Cannot log or change anything" and Caregiver "not finance or settings". Twelve records tables still had one `FOR ALL` policy that admitted every active partner, so a **View-only partner could add, edit and delete** vaccinations, pediatrician and dental visits, cry analyses, Early Intervention records, the new-baby checklist, birth-certificate details, health and life insurance, and college savings / contributions; **caregivers could read and write the finance records**.
- `children` DELETE allowed any write-capable partner, so **a caregiver (or co-parent) could delete the owner's child** and, by cascade, all of that child's records.
- `can_manage_child_finance` (the gate on the Financial surface) did not check the free-plan seat limit, so a co-parent put on hold by a plan lapse kept finance access.
- The same twelve policies keyed on the client-supplied `parent_id`, so a signed-in user could insert junk rows against any child id, and the owner could not see records a partner had entered. No such rows exist on live (0 partner-authored or foreign rows across the 12 tables).

**What changed:** migration `20261008010000_role_permissions.sql` (applied by the `migrate` job on merge, after founder approval).
- Care-tier records (vaccinations, pediatrician / dental visits, cry analyses, EI tracker + providers, new-baby checklist, birth certificates): every active partner can read; only the owner, co-parents and caregivers can write; View-only cannot write.
- Finance-tier records (college savings + contributions, life insurance, health insurance): owner and co-parents only, read and write, the same audience as the existing Financial surface.
- Only the owner can delete a child.
- `can_manage_child_finance` now honours the seat limit like every other access helper.
- New rows must carry the author's own id (authorship cannot be forged).

**Analysis:** narrows access to match the existing disclosures (invite role copy, Terms "Shared access", Privacy § 5 "co-parents or caregivers you explicitly invite"). No new collection, use, processor or retention change. The one widening, owners now seeing records their partners entered, is within the owner's own account. No Privacy / Terms copy change needed; non-material under 16 CFR § 312.5(a)(1).

**Code refs:** PR #282 (branch `claude/role-permissions-rls`). Fill in the commit hash at merge.

**Follow-ups:**
1. Seven tables still check write access against the client-supplied `parent_id` (`activity_plans`, `child_activities`, `ferber_check_ins`, `scheduled_visits`, `sleep_day_todos`, `sleep_plans`, `speech_practice_plans`), so a View-only partner can still insert rows of their own against the child (not visible to the owner). `child_memories` lets any partner, including View-only, add, edit and delete AI-memory notes. Same fix pattern; needs its own founder OK. P1.
2. Caregivers can still create a child under the owner's account and edit the child's profile (`children` INSERT / UPDATE). Decide whether that is "settings". P2.
3. Frontend: hide add / edit / delete controls on Records surfaces for View-only, and finance-tier data for caregivers, so they don't hit RLS errors. P2.

## 2026-10-08 — Partner role subs (legal "G" wording) and the owner's role switch

**Reviewer:** in-house (Claude `frontend`; legal's wording from `docs/handoff-2026-10-05-partners-team.md` § 4 "G", founder-approved). **Risk level:** Low (copy change plus an owner-only control over an existing RPC).

**What changed:**
- `ROLE_COPY` subs in `src/lib/partnerInvite.ts` now use legal's "G" wording: Co-parent "Everything except managing your team", Caregiver "Nanny · Sitter · Grandparent", View-only "Grandparent · Family friend". "Pediatrician" and "Daycare" are removed. The subs appear on the onboarding `PartnerRolePicker`.
- `PartnerManagement.tsx` gives the account owner a role switch (Co-parent / Caregiver / View-only) on each person, backed by the owner-only `set_partner_role` RPC. The person is not notified, as legal's approved AcceptInvite bullet says ("{Owner} can change your role … We don't send a notice when that happens.").
- The role descriptions (`ROLE_COPY.*.desc`) are unchanged. The Co-parent desc ("Full access. Logs, edits, manages everything.") still conflicts with the new Co-parent sub. It is waiting on a founder decision.

**Analysis:** the Co-parent sub is accurate: `partner_access` UPDATE and `set_partner_role` are owner-only, so co-parents can't manage the team. Restricting a role is only as true as the live RLS behind it. The companion permissions PR #282 merged and was applied to production on 2026-10-08 (migration `20261008010000_role_permissions`), so View-only and Caregiver now enforce what the copy promises (see the entry above). No change to data collected, purposes, processors, or retention.

**Code refs:** PR #280. Fill in the commit hash at merge.

## 2026-10-08 — SECURITY: feed / sleep / diaper logs readable with the public anon key via `family_moments`; anon-callable functions locked down

**Reviewer:** in-house (Claude `backend`; second pass 2026-10-09 before founder merge). **Risk level:** High (data exposure) → resolved when migration `20261008020000_security_hardening_anon_rpc.sql` is applied by the `migrate` job on merge. **Not applied to live. Merging applies it to production and needs founder approval first.**

**What was exposed (new finding).** The view `public.family_moments` (`20260501020000_family_moments.sql`, used by the caregiver home card) was a plain view owned by `postgres`. `postgres` bypasses RLS and owns the underlying tables, so the view ignored every row-level policy. The project's default table privileges also gave `anon` SELECT on it. Result: anyone holding the public anon key could call `GET /rest/v1/family_moments` and read **every feed, sleep and diaper entry in the database**: child id, author user id, timestamps, feed amount and method, sleep duration, diaper type, and log source. No names. Verified read-only on live 2026-10-08: as `anon` the view returned 772 rows across 2 children (all children with logs; 4 accounts exist). The migration's comment said "view inherits RLS from base tables"; that was wrong. The 2026-09-30 audit (follow-up 2) flagged the view from the security advisor but did not test it.

**Evidence of misuse.** Supabase log retention covers about 24 hours (2026-10-07T01:33Z to 2026-10-08T00:10Z). In that window there were no requests to `/rest/v1/family_moments` from anyone, and no anonymous `/rest/v1/rpc/*` calls. Anything before that window **cannot be ruled in or out from logs.**

**Also closed by this migration (2026-09-30 audit follow-ups):**
1. **Root cause** (follow-up 1). New functions in `public` are no longer executable by PUBLIC, `anon` or `authenticated` by default (`ALTER DEFAULT PRIVILEGES FOR ROLE postgres`). From now on every client-callable function needs an explicit `GRANT EXECUTE ... TO authenticated`. Added to the backend and QA lessons.
2. **`family_moments`** (follow-up 2). Now `security_invoker = true`, so the querying user's RLS applies. `anon` has no access; signed-in users keep SELECT. The owner and entitled partners see exactly what they can already read from the log tables. A paused, removed or out-of-entitlement partner no longer sees entries through the view.
3. **`delete_user_account()`** (follow-up 3). It was safe for anon (it raises "Not authenticated" when `auth.uid()` is null), and anon can no longer call it at all.
4. **`can_access_child` guard** (follow-up 4). Already fixed on live by `20260930100000_free_partner_seat.sql`. The new migration fails if the `_user_id = auth.uid()` guard ever disappears from `can_access_child`, `can_write_child` or `has_partner_access`.

**Function access after the migration.** Anon can execute only three token-based functions that a logged-out person needs: `complete_vpc_second_confirmation` (the COPPA email #2 link, often opened without a session) and the SLP share-page pair `get_home_program` / `toggle_home_program_day` (live only; that branch is not on `main`). Trigger functions can no longer be called directly by anyone. RLS helpers and signed-in RPCs stay available to signed-in users only, including `child_owner_is_premium` (the Flare+ check `usePremium` calls for partners; it landed on `main` while this PR was open, and it is already not anon-callable). `set_partner_role` stays signed-in only; Partner Management (PR #280) calls it after login. `lookup_partner_invitation` is signed-in only. The invite page still sends logged-out visitors to sign in before calling it (`AcceptInvite.tsx`, including the #283 pending-invite path), so anonymous invite-code probing stays closed. `touch_ai_memories_updated_at` gets a fixed `search_path`. The `mcp_*` tables keep RLS with no policies on purpose (service-role only, used by the `mcp` edge function).

**Why the filename is `20261008020000`, not `20261008000000`.** Live `supabase_migrations.schema_migrations` already records version `20261008000000` as `child_owner_is_premium` (PR #281) and `20261008010000` as `role_permissions` (PR #282). `deploy-functions.yml` skips a new file whose version prefix is already recorded and the job still succeeds. Shipping the original name would have merged this lockdown without applying it. The file now sorts after those two migrations.

**Disclosures.** No change to Privacy, Terms, FAQ or `/subprocessors` wording. This restores the access model those pages already describe (Privacy § 10 Security; only you and the adults you invite can see your child's data).

**Founder / counsel decision still open.** Whether the earlier exposures are a reportable security incident is still undecided. That covers the 2026-09-30 admin-RPC exposure and this `family_moments` exposure, which ran from the 2026-05 apply of `20260501020000` until this migration lands. Relevant facts: child activity logs (no names) for every child were readable without signing in for about 5 months; there is no evidence of access in the one day of retained logs; and the affected accounts appear to be pre-launch (2 children, 4 accounts). Weigh this against Privacy § 10 (Security), state breach-notification statutes (counsel to check whether these data elements, which include no names, meet each statute's definition of personal information), and COPPA 16 CFR § 312.8 (reasonable security). CLAUDE.md lists "material breach" as a trigger for outside counsel.

**Code refs:** PR #275, `supabase/migrations/20261008020000_security_hardening_anon_rpc.sql`. Fill in the commit hash at merge.

**Follow-ups:**
1. The default **table** privileges still grant `anon` full rights on every new table and view in `public`. RLS protects tables, but views and any table created without RLS are exposed. Consider a matching `ALTER DEFAULT PRIVILEGES ... ON TABLES` change (this needs explicit grants on every new table). P1.
2. After the migration applies: re-run the security advisor. Expected: `security_definer_view` gone; `function_search_path_mutable` gone; `anon_security_definer_function_executable` left only for the three token functions. Lint 0029 (`authenticated_security_definer_function_executable`) will still list the intentional signed-in RPCs and RLS helpers. Trigger functions (`handle_new_user`, `handle_new_user_subscription`, `dedupe_child_memory`, `enforce_vpc_on_child_insert`, `sync_email_confirmation_to_vpc`) should drop off both lists. The `mcp_*` "RLS enabled, no policy" info findings stay on purpose. This cannot be confirmed until the migration is applied. P0 at merge.
3. The SLP-branch functions (`start_pro_trial`, `get_home_program`, `toggle_home_program_day`) and their tables are live but not on `main` (backlog). Their grants are set here, but their source still isn't in this repo. P2.

---

## 2026-10-09 — Co-parent role copy simplified ("Same access as you")

**Reviewer:** in-house (founder decision 2026-10-09). **Risk level:** Low (copy only; no permission change).

**What changed:** in `src/lib/partnerInvite.ts`, the Co-parent sub changed from "Everything except managing your team" to "Same access as you", and the desc changed from "Full access. Logs, edits, manages everything." to "Full access. Logs and edits everything." This resolves the conflict noted in the 2026-10-08 role-switch entry. The desc appears on the owner's role switch, the onboarding role picker and AcceptInvite. The sub appears on the onboarding role picker.

**Analysis:** the founder confirmed that co-parents have the same data access as the owner, so there's no need to call out exceptions in the copy. Two actions stay owner-only, by founder decision on 2026-10-09: deleting a child, and managing the team (invite, change role, pause, remove). Neither is a data-access right. The approved AcceptInvite bullet "{Owner} stays in charge of this child's records and decides who's on the team" still covers team management, so the shorter Co-parent copy doesn't misdescribe access. The old desc's "manages everything" was the inaccurate part and is removed. No change to data collected, purposes, processors, or retention.

---

## 2026-10-09 — SECURITY: new tables and views no longer readable with the public anon key by default

**Reviewer:** in-house (Claude `backend`; live audit re-run read-only 2026-10-10 UTC). **Risk level:** Medium (latent exposure, no current leak found) → resolved when migration `20261009000000_default_table_privileges.sql` is applied by the `migrate` job on merge. **Not applied to live. Merging applies it to production and needs founder approval first** (draft PR #287).

**What was wrong.** Closes follow-up 1 of the 2026-10-08 `family_moments` entry. The database's default privileges gave the public `anon` key (and every signed-in user) full rights, including `TRUNCATE` and Postgres 17 `MAINTAIN`, on every new table, view and sequence created in `public`. RLS hid the rows on tables, but a view, or any table created without RLS, was readable by anyone holding the anon key. That is how `family_moments` leaked. `TRUNCATE` also ignores RLS. PostgREST cannot send it, but it was still granted.

**Live state before the change (read-only):** 73 tables and 1 view in `public`, all owned by `postgres`. RLS is on for all 73 tables. The one view (`family_moments`) is already `security_invoker` with no anon access, so there is **no definer view exposed to clients**. `anon` held every privilege on 70 tables. In the last 24 hours of edge logs there were **no anon-role data requests** to `/rest/v1/*`. Every non-signed-in request used the server-side secret key.

**What the migration does:**
1. **New objects.** Tables, views and sequences that `postgres` creates in `public` get **no anon privileges**. Signed-in users (`authenticated`) get only SELECT / INSERT / UPDATE / DELETE, with RLS as the control. No more TRUNCATE / REFERENCES / TRIGGER / MAINTAIN.
2. **Existing objects.** Anon (and PUBLIC) lose all access to every `public` table, view and sequence, with one exception: **`rights_requests` INSERT**, so the public `/rights-request` form (Privacy § 7) still works for a logged-out parent. Anon cannot read it back.
3. Signed-in users lose TRUNCATE / REFERENCES / TRIGGER / MAINTAIN everywhere. They keep exactly the read/write rights they had, so `family_moments` and `finance_account_sponsors` stay read-only. They lose all access to the `mcp_*` credential tables. Those were never client-readable in practice (RLS on, no policies). Only the `mcp` edge function (service role) and two SECURITY DEFINER RPCs use them.
4. **End-of-migration checks.** If any of these fail, the whole migration rolls back and the job fails: no PUBLIC/anon grant except the one above, no column grants, the `rights_requests` INSERT is still there, no extra signed-in privileges, the default ACL is correct, every client-readable view is `security_invoker`, and RLS is on for every `public` table. The checks that apply before the migration were dry-run against live's catalog; the checks that only hold after the revokes (no anon grant, no extra signed-in privileges) were tested locally (see the migration header).

**Logged-out flows checked:** `/auth` (auth API only), `/rights-request` (kept), `/vpc-confirm` and `/hp/:token` (SECURITY DEFINER RPCs, not affected), `/invite/:code` and the onboarding invite-paste (no DB call before sign-in), legal pages (no DB). One existing gap is unchanged: on signup with "Confirm email" on, `Auth.tsx` updates `profiles.data_consent_given_at` with no session. That already matched 0 rows under RLS. It now returns a permission error, which the code ignores. So the signup-time consent stamp is not recorded either way for email-confirmed signups. **P2:** move the stamp into `handle_new_user` (from signup metadata) or into the first signed-in load.

**New convention (backend + QA lessons).** A new table needs no anon grant and must not get one unless a logged-out page needs it. Any such grant needs a comment naming the page. New views still need `WITH (security_invoker = true)` plus `REVOKE ALL ... FROM PUBLIC, anon, authenticated; GRANT SELECT ... TO authenticated`. Without that, a new view now defaults to signed-in read/write instead of anon read.

**Disclosures.** No change to Privacy, Terms, FAQ or `/subprocessors` wording. This makes the database default match what Privacy § 10 already promises.

**Follow-ups:**
1. `postgres`'s default ACL in the `storage` schema still grants anon full rights on new tables there. We never create tables in `storage`, so the risk is low. P3.
2. `supabase_admin`'s default ACL in `public` still grants anon full rights. Only platform tooling creates objects as that role, and `postgres` cannot change it. The migration fails if such an object exists today. One created later would only be caught by the security advisor or by re-running the migration's checks. P3.
3. After the merge applies the migration, confirm on live that `has_table_privilege('anon', <every public relation>, 'SELECT')` is false except where expected, that `pg_default_acl` shows `authenticated=arwd` for `r`, and re-run the security advisor. P0 at merge.

**Code refs:** draft PR #287, `supabase/migrations/20261009000000_default_table_privileges.sql`. Fill in the commit hash at merge.

## 2026-10-12 — Home AI daily briefing removed; morning briefing push retired

**Reviewer:** in-house (founder decision 2026-10-12). **Risk level:** Low (a feature is removed; no new data collection, purpose, or processor).

**What changed:** the Home "daily briefing" card (an AI read-back of logged feed / sleep / diaper counts) is removed, and the app no longer calls the `briefing` edge function. The `briefing` function itself stays deployed and unused for now, so the Anthropic processor set is unchanged. The `daily_briefing` morning push (deterministic, no LLM) is no longer generated by `check-notifications`, and its toggle is removed from Profile → Notifications. The `daily_briefing` key stays in stored prefs and is ignored. Flare+ paywall copy no longer promises "Daily AI briefings": the perk now reads "Nap & feed predictions". The Profile "AI & Data" disclosure now reads "weekly insights, Visit Prep questions, and in-app suggestions" and drops "You may disable briefings in Preferences at any time", because that control no longer exists.

**Analysis:** Privacy § 2 and § 4, `/subprocessors`, the FAQ, CoppaDirectNotice and signup / invite consent text still mention daily briefings. They're left as is on purpose. Disclosing a purpose we no longer exercise is over-disclosure, not a deceptive omission, and the function is still deployed and may return in another form. Revisit those pages when the founder decides what replaces the briefing, or if the `briefing` function is deleted. Removing the paywall claim avoids advertising a paid feature that no longer exists (FTC Act § 5).

---

## 2026-10-12 — Adaptive wake windows: derived wake-window summary added to weekly insights

**Reviewer:** in-house (founder approved the feature 2026-10-12). **Risk level:** Low (no new data category, no new processor, no schema change).

**What changed:** the Sleep Coach now computes one personalized wake window per child (`src/lib/wakeWindow.ts`, spec `specs/002-adaptive-wake-windows/`). Parents can accept or dismiss a suggested small change; the choice is stored in the existing `sleep_plans.overrides` jsonb (`wake_window_target_min`, `wake_window_from_min`, `wake_window_set_at`, `wake_window_dismissed_at`). The `weekly-insights` request may now include a `wakeWindow` block: the age-typical range, the child's current personal wake window in minutes, short signal codes derived from the last 7 days of sleep logs (e.g. "short naps after longer stretches"), and the allowed options. The model may only choose among those options; the server validates the answer and nothing changes until a parent taps "Try it".

**Analysis:**
- **Data sent to Anthropic.** Weekly insights already send the child's first name, age and a 7-day sleep summary (Privacy § 4: "the relevant logged activity"). The new block is derived from those same sleep logs (numbers and codes only, no free text, no timestamps). Within the existing disclosure; no Privacy, `/subprocessors`, FAQ or consent change.
- **Storage.** The accepted target and dismissal timestamps live on the child's existing `sleep_plans` row under existing RLS, are included in Export My Data with the plan, and are deleted with the child or account. No retention change.
- **Not medical advice.** Copy is suggestive and cue-led ("you might try", "follow your baby's lead"), never diagnostic, and includes the AAP safe-sleep line for naps that happen in a car seat or swing. No pediatrician prompt is triggered by wake-window length alone.
- **Age gates.** No stretch suggestions under 4 months corrected age, or between 3.5–4.5 months.

**Code refs:** `src/lib/wakeWindow.ts`, `src/components/SleepCoachCard.tsx`, `src/hooks/useSleepPlan.tsx`, `src/pages/dashboard/WeeklyInsightsPage.tsx`, `supabase/functions/weekly-insights/index.ts`, `supabase/functions/_shared/wakeWindowInsight.ts`, `supabase/functions/_shared/personas.ts`. Fill in the commit hash at merge.

---

## 2026-10-12 — Signup consent stamped server-side; account-deletion Storage purge fixed; backup-retention and legacy-memory P0s closed

**Reviewer:** in-house (founder approval 2026-10-12; Claude `backend`, live state checked with read-only SQL). **Risk level:** Medium (a consent record was missing for every account, and account deletion did not cover every Storage bucket) → resolved when this PR merges and the `migrate` + function-deploy jobs run. **Merging applies migration `20261013000000_signup_consent_stamp.sql` to production and needs founder approval first.**

### 1. Signup Terms/Privacy consent was never recorded (fixed going forward)

**What was wrong.** The signup form requires the Terms/Privacy checkbox, but the timestamp was written by a client `profiles` UPDATE right after `signUp()`. With "Confirm email" on there's no session yet, so the UPDATE matched no row under RLS (since `20261009000000` it gets a permission error, which the code ignored). Live on 2026-10-12: `data_consent_given_at` is NULL on **all 5 profiles**. This closes the P2 in the 2026-10-09 entry.

**Fix.** `Auth.tsx` now sends `data_consent_version` in signup user metadata and no longer runs the client UPDATE (commit 94e5ba8). The `handle_new_user()` trigger on `auth.users` copies that value into `profiles.data_consent_version` and stamps `data_consent_given_at` with the **server's** `now()`. It never uses a client timestamp. The stamp is only written when the key is present: accounts created from the dashboard or admin API, which have no consent metadata, stay NULL. The trigger also copies the signup `full_name`. That value has always been sent but was never stored, so partner "logged by" names fell back to "Family". The trigger keeps its earlier behavior (insert `id`, `email`) and has no client EXECUTE grant. The migration fails if the function stops stamping consent, loses SECURITY DEFINER, becomes client-callable, or has no enabled `auth.users` trigger. Tested locally (Postgres 16): applied twice, then insert with metadata, insert without metadata, insert with blank metadata, then the assertion's negative path.

**Signup paths checked.** `Auth.tsx` is the only `supabase.auth.signUp` call. There is no OAuth / OTP / ID-token signup. Partner invitees sign up through the same `/auth` form (AcceptInvite → `/auth`, with the invite code carried in the same metadata), so they get the same stamp.

**Existing 5 accounts: no backfill, by decision.** We will not fabricate a consent timestamp. What each account does carry (live, 2026-10-12):

| Created | Signup metadata | `vpc_method` / VPC email #1 | VPC complete | Direct notice ack | Typed-name attestation | Partner consent (`partner_access.consent_acknowledged_at`) |
|---|---|---|---|---|---|---|
| 2026-04-24 | full_name only | email-plus / yes | no | no | no | yes (1) |
| 2026-05-08 | full_name only | email-plus / yes | no | yes | no | — |
| 2026-05-09 | full_name only | email-plus / yes | yes | yes | yes | — |
| 2026-05-23 | full_name only | email-plus / yes | yes | yes | yes | — |
| 2026-10-08 | none (dashboard/admin-created, confirmed at insert) | none / no | no | no | no | yes (1) |

Two accounts have the full COPPA record (direct notice, typed-name signature, email #2). Two partner accounts have an invite-acceptance consent stamp. The 2026-04-24 and 2026-05-08 accounts have only the signup email confirmation, plus, for 05-08, the direct-notice acknowledgement. All 5 look like pre-launch / founder test accounts. `data_consent_given_at` stays NULL for all 5.

### 2. Account-deletion Storage purge did not match the real buckets (fixed)

**What was wrong.** `delete-account` and `inactive-account-purge` each kept their own list, `["feedback-screenshots", "milestone-photos"]`. Live buckets are `child-photos`, `milestone-photos` and `pediatrician-exports`, all private. `feedback-screenshots` does not exist. So `child-photos` and `pediatrician-exports` were never purged. Three more bugs: listing was one folder deep, so files in sub-folders were skipped. `delete-account` removed a page and then advanced the offset, which skips a page for any user with more than 1,000 files. `inactive-account-purge` read only the first 1,000.

**Storage map (live policies + code, 2026-10-12).** Every bucket's policies pin the first folder to the owner's uid (`{uid}/...`). No bucket uses a child-scoped path.

| Bucket | Live? | Writer today | Objects on live | Purged before | Purged now |
|---|---|---|---|---|---|
| `child-photos` | yes, private | none | 0 | no | yes |
| `milestone-photos` | yes, private | none (milestone photos retired 2026-06-21) | 1 (an orphan from 2026-05-27, under an existing user's uid) | top level only | yes, recursive |
| `pediatrician-exports` | yes, private | none | 0 | no | yes |
| `feedback-screenshots` | **no** | `FeedbackDialog` → `{uid}/{ts}.{ext}` | — | listed, errored | listed; "bucket not found" is reported and the purge continues |

**Fix.** One shared list and helper in `supabase/functions/_shared/storagePurge.ts`, used by both functions. It walks sub-folders, lists everything before removing anything, removes in batches, keeps going if one bucket fails, reports found / deleted / error for each bucket, and refuses a non-UUID uid (an empty prefix would list every user's files). Storage still runs before the SQL purge. No bucket is child-scoped, so nothing needs the children rows the SQL purge deletes. `src/test/storagePurge.server.test.ts` (vitest, so it runs in CI's `npm test`) covers this with a fake Storage client: nested folders, pagination plus batching with no skipped pages, one bucket's list error, another bucket's remove error, a missing bucket, an empty user, the non-UUID guard and the depth guard. This **stands in for the "end-to-end test in dev" P0**. There is no dev project, so a live Storage deletion is still unproven (see follow-up 2).

**Feedback screenshots are broken on live.** The bucket doesn't exist, so every screenshot upload fails. The user sees "Failed to upload screenshot. Sending feedback without it." and the text feedback still saves. Even with the bucket in place, the code would still fail: there is no INSERT policy on live. `20260407000003` (which created the bucket and its INSERT policy) is recorded as applied in `schema_migrations`, but both the bucket and the INSERT policy are now missing on live, removed by some path outside the repo's migrations. Only the own-read SELECT policy from `20260416000000` is left. The code also stores a `getPublicUrl` link to what would be a private bucket. No bucket was created in this pass.

**Single-child deletion.** The app has no delete-child path (`useChildren` has add and update only; deleting a child is owner-only per the 2026-10-09 decision, but there's no UI). So no child-delete can leave files behind today. Privacy § 8, however, says "When you delete your account or a child's record, primary database records are removed within 7 days. Files in object storage are deleted within 30 days." A parent can only delete a child's record through a `/rights-request` handled by hand.

### 3. Backup retention (P0 closed)

Supabase docs, "Database Backups" (https://supabase.com/docs/guides/platform/backups, read 2026-10-12): Free plan: no automatic backups. Pro: last 7 days of daily backups. Team: 14 days. Enterprise: "up to 30 days". Point-in-Time Recovery add-on retention: 7, 14 or 28 days (https://supabase.com/docs/guides/platform/manage-your-usage/point-in-time-recovery), and enabling PITR replaces daily backups. Database backups do not contain Storage objects. **Every plan's maximum is 30 days or less, so "no longer than 30 days" (Privacy § 8) holds whatever tier the project is on.** One caveat: the project's tier and PITR setting couldn't be read with the tools available. Only an Enterprise contract with custom retention could exceed 30 days. The founder can confirm in the dashboard (Organization → Billing for the plan; Database → Backups for the daily-backup / PITR window). We take no off-platform dumps: no `pg_dump` / `db dump` in `.github/` or `scripts/`.

### 4. Legacy AI-memory cleanup (P0 closed)

Verified on live 2026-10-12: migration `20261007000000_purge_legacy_auto_memories` is in `schema_migrations`. `child_memories` has 0 rows (0 before the 2026-10-07 cutoff), and `ai_memories` has 0 rows.

### Found in this pass, not fixed (founder decision needed)

- **P0 — the COPPA VPC gate can be bypassed by the parent's own client.** `profiles` has an `UPDATE` policy `auth.uid() = id` with no column restriction, and `authenticated` holds UPDATE on every column. A signed-in parent can PATCH their own `vpc_completed_at` (and `vpc_*`, `coppa_attestation_*`, `data_consent_*`) through PostgREST. `enforce_vpc_on_child_insert` trusts `vpc_completed_at`, so this skips VPC email #2 and the typed-name signature. Fix: column-level `REVOKE UPDATE` on the consent/VPC columns from `authenticated` (or a BEFORE UPDATE guard trigger), after checking the client writers (`CoppaDirectNotice.tsx`, `OnboardingWizard.tsx`, `useNotificationPrefs`) and moving any consent stamp they write into a SECURITY DEFINER RPC. The same gap makes `data_consent_given_at` editable by the user, which weakens it as an audit record.
- **P1 — Privacy § 8 promises child-record deletion that has no self-serve path** (see item 2).
- **P2 — `inactive-account-purge` examines only the first 200 auth users** (`listUsers` page 1). It doesn't matter at today's 5 accounts, but past 200 users some accounts would never be warned or purged.

**Disclosures.** No change to Privacy, Terms, FAQ or `/subprocessors` wording.

**Code refs:** this PR (`claude/consent-stamp-and-legal-p0s`): `supabase/migrations/20261013000000_signup_consent_stamp.sql`, `supabase/functions/_shared/storagePurge.ts`, `supabase/functions/delete-account/index.ts`, `supabase/functions/inactive-account-purge/index.ts`, `src/test/storagePurge.server.test.ts`, `src/pages/Auth.tsx` (94e5ba8). Fill in the merge hash.

**Follow-ups:**
1. After merge: confirm on live that `pg_get_functiondef('public.handle_new_user()')` stamps consent and `has_function_privilege('authenticated', 'public.handle_new_user()', 'EXECUTE')` is false. After the next real signup, confirm that profile has `data_consent_version = '1.0'` and a non-null `data_consent_given_at`. Re-run the security advisor. P0 at merge.
2. Live Storage deletion is still untested. With a throwaway account, upload one file under `{uid}/` in `milestone-photos`, delete the account, and confirm the `delete-account` response reports `deleted: 1` and the object is gone. P1.
3. Feedback screenshots: either create a private `feedback-screenshots` bucket with an own-folder INSERT policy and change `FeedbackDialog` to store the path (not a public URL), or remove the screenshot picker. P2.
4. Decide on the VPC-gate / consent-column lockdown above. P0.

---

## 2026-10-14 — Security audit: COPPA column lock, invite consent, cron caller check, on-device invite QR

**Reviewer:** in-house. **Risk level:** High (a signed-in parent could set `vpc_completed_at` and skip email #2; an unauthenticated caller could start the account-purge job) → fixed in code, **not applied**. **Merging applies `20261014120000_security_audit_fixes.sql` to production and needs founder approval first.** Do not merge until that approval.

**What changed, and why it is in this log:**

1. **VPC email-plus can no longer be self-completed.** A BEFORE UPDATE trigger rejects client changes to `vpc_*`, `email`, `inactive_purge_warned_at`, and `data_consent_*`. `postgres` and `service_role` still write them (`handle_new_user`, the email-confirmation trigger, `send-vpc-email`, `complete_vpc_second_confirmation`, the purge job). `CoppaDirectNotice` still writes the typed-name columns; the child-insert gate is still `vpc_completed_at`. The second-confirmation token is stored as `sha256:<hex>`. The email still carries the raw token. Existing tokens are hashed in the same migration, so a link already sent keeps working and a profile read no longer returns a usable token. Closes follow-up 4 of the 2026-10-12 entry.
2. **Invite acceptance requires `_consent = true`.** The one-argument `accept_partner_invitation` is dropped. A re-accept stamps `consent_acknowledged_at` again. `AcceptInvite` sends true only when the checkbox is checked. An older bundled iOS build will fail this call until it is updated.
3. **`partner_access.partner_id` cannot be pointed at a different user**, and the consent timestamp cannot be edited from the client. Role, pause, and revoke are unchanged.
4. **Child `parent_id` cannot be changed**, and a partner cannot insert a child owned by someone else. That insert path also skipped the VPC trigger, which only checks the row when `parent_id` is the caller.
5. **Cron functions require the service-role bearer.** `inactive-account-purge` and `reactivate-nudge` (`verify_jwt = false`) previously ran for any caller. The purge job now walks every page of users, not the first 200, so the 24-month deletion in Privacy § 8 is not capped at the first page.
6. **Invite QR codes are drawn on the device.** The invite URL is no longer sent to api.qrserver.com. That host was not on `/subprocessors`. No new subprocessor is added (`qrcode` runs locally).

**Disclosures.** No change to Privacy, Terms, FAQ, or `/subprocessors` wording. The QR change removes an undisclosed recipient rather than adding one.

**Code refs:** `docs/security-audit-2026-10.md`, `supabase/migrations/20261014120000_security_audit_fixes.sql`, `supabase/functions/_shared/serviceRoleAuth.ts`, `supabase/functions/send-vpc-email/index.ts`, `src/pages/AcceptInvite.tsx`, `src/components/onboarding/InviteShareSheet.tsx`. Fill in the merge hash.

**Follow-ups:** the ten `parent_id`-keyed tables listed in the audit (M2) are unchanged. Storage upload limits and the missing `feedback-screenshots` bucket are unchanged (see 2026-10-12).

---

## 2026-10-14 — iOS server push (APNs): shipped dormant

**Reviewer:** in-house (`legal` agent pre-review, founder decisions). **Risk level:** Low while dormant. Opt-in feature, no new child data category.
**Scope:** `supabase/migrations/20261014130000_push_devices.sql`, `supabase/functions/_shared/apns.ts`, `supabase/functions/_shared/pushNotify.ts`, `supabase/functions/check-notifications/index.ts` (push fan-out), `src/lib/pushNotifications.ts`, `src/components/PushSoftAsk.tsx`, `src/components/PushNotificationSetting.tsx`, `src/components/PushBridge.tsx`, `src/lib/exportUserData.ts`. PR #295.

**Founder decisions (2026-10-14):**
- **Not going live yet.** Push ships dormant: the app build flag `VITE_PUSH_ENABLED` is off, so the app registers no device token and the push UI is hidden. `APNS_*` secrets stay unset, so the sender sends nothing. While dormant, no push token is collected and nothing goes to Apple, so Privacy, Terms and `/subprocessors` wording is **deferred to go-live** (below).
- **Opt-in for every role.** A push goes only to a user whose `notification_prefs.push_enabled` is explicitly `true`, set by tapping "Turn on". Co-parents and caregivers both get pushes once they opt in. Viewers never get pushes; they still see the in-app bell.
- **Export My Data includes `push_devices`**, raw token included. The token can't be used to sign in, and it's the parent's own data.

**Controls in code:** owner-only RLS, with SELECT/DELETE only for `authenticated` (writes go through SECURITY DEFINER RPCs that check token format and keep at most 10 devices). Tokens are deleted on sign-out (best effort, 3 s timeout), on account deletion (`auth.users` cascade), when Apple reports them dead, and by the daily purge of tokens unused for 90 days (`push-devices-stale-purge-daily`). The payload to Apple is fixed per-type lock-screen copy plus an in-app route only: no child name, no health detail, no ids (denylist test). Pushes respect mutes, quiet hours (appointment reminders are in-app only during quiet hours) and the daily cap. Logs hold counts only.

**COPPA:** the token is a persistent identifier collected from the parent's device and keyed to the parent's or partner's account, so it is the parent's personal information. Even on the conservative view, it is used only to deliver reminders the parent asked for (support for internal operations, 16 CFR § 312.5(c)(7)). No child-linked identifier goes to Apple. No VPC or direct-notice change. No re-engagement or marketing pushes: `reactivation` does not go through the push fan-out, and any future one needs a new review (Apple Guideline 4.5.4).

**Go-live checklist (P0 before setting `VITE_PUSH_ENABLED=true` or the `APNS_*` secrets):**
1. Privacy § 2 (push token), § 3 (purpose and lock-screen rule), § 5 (Apple as delivery service under the Apple Developer Program License Agreement, not a DPA), § 9 (retention, including the 90-day purge and the offline sign-out caveat). Use the pre-review redlines in the PR #295 thread.
2. Add Apple (APNs) to `/subprocessors` and honor the 30-day subscriber notice in Privacy § 5. Email subscribers, or record that there are none, at least 30 days before go-live.
3. Optional Terms § 8 line: reminders may be delayed or not delivered.
4. Counsel questions still open: (a) is the ADPLA a sufficient CCPA service-provider contract for Apple; (b) can subprocessor notice for an opt-in feature run at the same time as launch.

**Note:** Privacy page numbering has moved (retention is § 9, geo-block § 12). CLAUDE.md still cites § 8 / § 11.

## 2026-10-16 — Flare+ shared-access seats raised from 2 to 4

**Decision (founder, 2026-10-16):** Flare+ includes 4 additional people (was 2). Free stays at 1. Reason: a co-parent takes a seat, so 2 left a two-parent family room for only one caregiver; 4 covers a co-parent plus two grandparents and a nanny.

**Changed:** migration `20261016000000_flare_plus_four_seats.sql` (`partner_seat_limit()` + trigger messages), `MAX_ADDITIONAL_USERS` in `src/lib/partnerInvite.ts`, Terms § Shared access ("four on Flare+", Last reviewed bumped to October 16, 2026), FAQ shared-access answer, UpgradeSheet bullet, `docs/billing-launch-kit.md`.

**Risk:** Low. More generous to the user, no change to consent, roles, lapse rule (oldest partner keeps access; others on hold, nothing deleted) or data handling. Every invitee still goes through the AcceptInvite consent box. App Store / Stripe product descriptions that mention "2" need a manual update outside the repo if they exist.

## 2026-10-16 — Caregiver seats: log only, or log + sleep & feed coach; View-only role retired

**Decision (founder, 2026-10-16):** the roles offered are Co-parent and Caregiver. View-only is no longer offered (0 live viewer rows; new ones are blocked by a CHECK). Co-parents keep the same access as the owner. On Flare+ the owner picks "Log only" (default) or "Log + sleep & feed coach" for each caregiver. On the free plan caregivers are log only and the choice is hidden. If Flare+ lapses the stored choice is kept with no effect and applies again on renewal. Existing caregivers were backfilled to coach on.

**Changed:** migration `20261016110000_caregiver_coach.sql` (`caregiver_coach` on `partner_access` and `partner_invitations`), FAQ shared-access answer (the "view or log activity" line now says what each role gets), role pickers and copy in `src/lib/partnerInvite.ts`, `PartnerRolePicker.tsx`, `InviteShareSheet.tsx`, `PartnerManagement.tsx`, coach gating in `PremiumGate.tsx` and `CaregiverHome.tsx`, `caregiver_coach` added to the invitations columns in Export My Data (`src/lib/exportUserData.ts`; `partner_access` already exports every column).

**Risk:** Low. The coach is on-device math over logs a caregiver can already read through RLS, so no data reaches anyone new and no new child-data category is collected. No change to Privacy, Terms, consent, seat limits, or the AcceptInvite consent box. The flag is a UI setting only the owner can change (existing owner-only UPDATE policy).

## 2026-10-17 — Caregiver notes now notify the parent and co-parents (in-app)

**Decision (founder, 2026-10-17):** when someone sends a note from the caregiver note panel, the child's owner and every co-parent who currently has access get an in-app notification. The bell shows the note in full. No phone push yet.

**Changed:** migration `20261017000000_caregiver_note_notifications.sql` (AFTER INSERT trigger `caregiver_notes_notify` → `notify_caregiver_note()`, new `notifications.caregiver_note_id` column, `caregiver_notes` INSERT policy now requires `author_id = auth.uid()`), `caregiver_note` push copy in `supabase/functions/_shared/pushNotify.ts`, bell icon in `src/components/NotificationBell.tsx`, daily-cap exemption in `supabase/functions/_shared/notificationCap.ts` (used by `check-notifications`).

**Data flow:** the caregiver's free-text note (whitespace collapsed, capped at 280 characters) and the author's name (the family's label for them, else the first word of their profile name only, never the surname, else "Your caregiver" / "Your co-parent"; same precedence as `get_family_display_names`) are copied into the owner's and co-parents' own `notifications` rows. These are people who could already read the note through `caregiver_notes` RLS, so no data reaches anyone new: same family, same RLS boundary (`notifications` is own-row only). Paused, revoked or over-seat co-parents (`partner_within_entitlement`) and other caregivers get nothing. The author isn't notified about their own note.

**Retention / deletion:** each copy references its note (`ON DELETE CASCADE`), so it is deleted when the note is: when the child is deleted, or when the author deletes their account (the note cascades from `auth.users`). A recipient's rows go with their own account (`_purge_user_data` deletes `notifications` by `user_id`). Export My Data already includes `notifications` (all columns) and `caregiver_notes`.

**Push:** none sent. Push fan-out only runs from `check-notifications` for rows it creates. `PUSH_COPY.caregiver_note` is generic lock-screen copy ("New note" / "There's a new note about your baby.", route `/dashboard`; neutral because owners and co-parents write notes too): no child name, no author name, no note text, so it already meets the lock-screen rule. It's covered by the 2026-10-14 push go-live checklist.

**Risk:** Low. No new subprocessor, no new child-data category, no change to Privacy, Terms, consent or VPC. Authorship pinning closes a small gap: before this, a family writer could insert a note under another person's id. That only mattered in the panel until the author's name started appearing in other people's notifications.

**Daily cap:** `check-notifications` no longer counts `caregiver_note` rows toward a parent's daily nudge cap, so a day with several notes can't suppress sleep, diaper or allergen reminders. This changes only which existing rows the cron counts; it is not a data change (nothing new is stored, shared, kept or deleted).

## 2026-10-18 — Offline logging: on-device cache and offline write queue

**Decision (founder, 2026-10-18):** the iOS app lets parents log feeds, sleeps and diapers with no connection, and the logs sync when the phone is back online (plan: `tasks/todo-offline-logging.md`).

**Reviewer:** in-house (`legal` agent pre-review). **Risk:** High until Privacy § 2 was corrected (its "strictly to keep you signed in" local-storage line would have become false; FTC Act § 5). Low once the redlines below land. No new subprocessor, no new child-data category, no change to VPC, the direct notice or partner consent.

**Data flow:** on the parent's own phone only (Capacitor native build; nothing is persisted on web), IndexedDB holds (a) the cached child profile, recent `feeding_logs`, `sleep_logs`, `diaper_logs` (and screens derived only from them), the display names of family members who logged those rows, and the role / plan flags those screens gate on, with anything not refreshed for 7 days removed (`PERSISTED_QUERY_ROOTS` in `src/lib/offlineCache.ts`; health records, milestones, sleep plans and AI responses are not stored), and (b) a queue of feed/sleep/diaper writes made offline, kept until they upload to the same Supabase backend. The store is keyed to the signed-in user id (`gf-offline-cache:{uid}`); any other account's store is deleted on restore. No AI calls happen offline.

**Clearing:** sign-out (and Delete Account, which signs out after the server delete) clears the device store *before* the session ends, after warning if writes haven't synced. On reconnect, if `auth.getUser()` reports a missing session or `user_not_found` (account deleted or session revoked), the device store is wiped; other auth errors (e.g. `bad_jwt` from a skewed clock) leave it alone. When a child is no longer returned by RLS (deleted, access revoked or paused), its cached data and queued or failed writes are discarded. Cached reads older than 7 days are dropped; queued writes never expire.

**Disclosures changed:** Privacy § 2 (device storage also supports offline use), § 9 (new "Copies on devices" paragraph), § 10 (server encryption scoped to servers; new "Data on your device" paragraph, which says we add no separate on-device encryption), § 11 wording aligned to "Last reviewed". FAQ: shared-access, delete-account and "what data" answers. Terms § 8 (Disclaimer of warranties): unsynced offline logs may be lost. Privacy and Terms "Last reviewed" set to October 18, 2026. Effective dates unchanged.

**Materiality / notice:** non-material under Privacy § 11 (no new collection, use, recipient or category), so no 30-day advance notice and no renewed VPC. The Privacy § 5 subprocessor notice doesn't apply.

**COPPA:** not new collection or disclosure. Add the on-device cache to the § 312.8 written security program. Its retention is disclosed under § 312.10 on the conservative reading.

**Outstanding / for outside counsel (when commissioned):** (1) Does amended § 312.10 require the on-device cache's retention to appear in the online notice? (Disclosed anyway.) (2) Is a WKWebView IndexedDB copy in the parent's iCloud backup outside our COPPA/HBNR scope? Separately, decide whether to exclude it from backup. (3) Is "cleared the next time it connects", with no time limit, enough for the deletion promise, or do we need a maximum device-retention period?

**Code refs:** feature PR on branch `claude/offline-logging` (hash to fill in on merge).

## 2026-11-03 — App Store v1: Flare+ free during early access; iOS purpose strings trimmed

**Decision (founder, 2026-11-03):** v1 ships with Flare+ free for every account during early access (`subscriptions` row `tier='plus'`, `status='active'`, `provider='early_access'`, backfilled and set on signup by the companion backend migration; see the next entry for the migration and the App Review demo account). Early-access copy shows to every premium account while the flag is on, including comp accounts whose provider is NULL. There is no purchase flow on iOS or web; in-app purchase comes in v1.1.

**Reviewer:** in-house (`frontend` agent, for the `legal` agent / founder to confirm). **Risk:** Low. More generous to the user; no new collection, use, recipient or category of data; no change to Privacy, VPC, the direct notice or partner consent.

**Terms § 5 (Your account):** new "Flare+ during early access" paragraph: Flare+ is free during early access; nothing in the app starts a paid plan; before we start charging we will tell users in advance in the app and by email and they will choose whether to subscribe; nothing converts to paid automatically. The existing subscription / free-trial / auto-renewal / cancellation / refund paragraph stays for later, retitled "(once paid plans launch)" and scoped by the paragraph above. The fixed $9.99 / $59.99 prices were replaced with "at the prices shown in the app when you subscribe", because no price is offered anywhere in v1. Before paid plans launch, put the real prices and the ROSCA / Cal. B&P § 17602 disclosure back next to the purchase button (the paid `/upgrade` paywall still carries it, behind `FLARE_PLUS_EARLY_ACCESS` in `src/hooks/usePremium.tsx`). Last reviewed bumped to November 3, 2026; Effective date unchanged.

**FAQ:** new "What does Flare+ cost?" answer with the same early-access statement; "(for Flare+ subscribers)" became "(on Flare+)" in the third-parties answer.

**In-app copy:** with `FLARE_PLUS_EARLY_ACCESS` on, no reachable surface shows a price, a trial or a purchase button. `/upgrade` shows "Flare+ is free during early access" with a Back button; the UpgradeSheet, PremiumGate, PartnerManagement and Milestones teasers say "See Flare+" and "Free during early access"; Partner Access shows "Flare+, free during early access". AcceptInvite's consent copy said "Flare+ includes two" people, stale since the 2026-10-16 seat change; it now says four, matching Terms and FAQ.

**Cry insights (App Review 1.4.1):** the result says "Could be …" / "Possible reason" with "a N% match to this sound pattern" instead of "Sounds like …" / "N% confident", the Home hint is "Get a hint about a cry" (was "Decode a cry in seconds"), and every result shows "Not medical advice. If your baby seems unwell or the crying worries you, call your pediatrician." (`CRY_RESULT_DISCLAIMER` in `src/lib/cryFeatures.ts`). Audio is still analyzed on the device. Only the result (category, match score, acoustic features) is saved, and only when the parent taps "Log this".

**iOS Info.plist purpose strings (App Review 5.1.1), `codemagic.yaml`:** removed `NSFaceIDUsageDescription`, `NSSpeechRecognitionUsageDescription` and `NSPhotoLibraryAddUsageDescription` (they described Face ID sign-in, hands-free logging and saving milestone photos, none of which the app has). Uninstalled the unused `@capacitor/camera`, `capacitor-native-biometric` and `@capacitor-community/speech-recognition` plugins and deleted the two dead hooks that imported them. Kept and rewrote:
- Microphone: "Grace Flare uses the microphone when you record a cry in Cry insights. The recording is analyzed on your device and never uploaded."
- Camera: "Grace Flare uses the camera only when you choose to take a photo to attach to feedback or record a video clip for Cry insights."
- Photo library: "Grace Flare opens your photo library only when you choose a photo or video to attach, such as a screenshot for feedback or a clip for Cry insights."

**Materiality / notice:** non-material. No Privacy change, so no 30-day notice and no renewed VPC.

**Before charging (v1.1):** send the advance in-app and email notice promised in Terms § 5 and the FAQ; get an affirmative opt-in from each user (no auto-conversion from the early-access row); restore prices and the auto-renewal disclosure in Terms § 5 and on the paywall; log that pass here.

**Code refs:** branch `claude/app-store-v1` (hash to fill in on merge).

## 2026-11-03 — Flare+ early-access migration; App Review demo account

**Files:** `supabase/migrations/20261103000000_flare_plus_early_access.sql`, `supabase/seed/app-review-demo.sql`. **Reviewer:** in-house (`backend` agent; `qa` agent verified both against the live schema read-only, 2026-11-03). **Risk:** Low.

**Migration (applies to production on merge; founder approves the merge):** adds `'early_access'` to the `subscriptions.provider` check; gives every account without a real billing provider and without an existing comp `tier='plus'`, `status='active'`, `provider='early_access'`, with no end date; new signups get the same row through `handle_new_user_subscription()`. The partner-notification trigger is off for the bulk statement only, so partners get no "access is back on" messages for a grant that isn't news. No new data is collected, used or shared. **v1.1 reversal:** restore the free default for signups, then downgrade only `WHERE provider = 'early_access'`, after the advance notice and opt-in promised in Terms § 5 (see the entry above). The two hand-granted comps (provider NULL) are untouched.

**App Review demo account:** `appreview@graceflare.com` is a company-owned test login for Apple's reviewers. Its child ("Sunny") is fictional, so no child's personal information is collected and the § 312.5 consent requirement isn't triggered. The seed stamps the direct-notice, attestation and VPC columns so the reviewer can use the app without receiving the second consent email. It records this honestly: `vpc_method = 'app_review_demo'`, attestation name "App Review demo account (Grace Flare LLC)", IP NULL. **Rules:** (1) exclude `vpc_method = 'app_review_demo'` from any consent reporting or audit counts; (2) never reuse this method for a real family; (3) the password lives only in App Store Connect, never in git; (4) keep the account while the app is in review and for later updates, and delete it if the app is withdrawn.

**Code refs:** branch `claude/app-store-v1` (hash to fill in on merge).

## 2026-11-03 — Legal pass on App Store v1 copy; Privacy § 2 reconciled with the App Store label

**Reviewer:** in-house `legal` agent (pre-review, not legal advice), applied by the parent session. **Risk:** Medium before these fixes (the policy didn't list data the app already collects, and the App Store label has to match the policy); Low after.

**Terms § 5 / FAQ / /upgrade:** the early-access paragraph now promises **at least 30 days'** notice in the app and by email, matching the fee-change rule in § 13. It also says what happens if a user doesn't subscribe: the account moves to free, logs stay, Flare+-only features stop, and seats beyond the free allowance go on hold. "Shared access" now covers early access ending as well as a paid plan ending. UpgradeSheet's false "Free tier keeps 30 days" claim was removed (there is no history gate).

**Privacy § 4:** "(for Flare+ subscribers)" became "(on Flare+, which every account has during early access)". Flare+-only processing (Anthropic weekly plans, `cry_analyses`, 4 partner seats) now reaches every account, not just comps. The direct notice and § 4 already cover it, so there's no new recipient or category.

**Privacy § 2:** added disclosures for collection that already happens: growth, vaccinations, pediatrician/dental visits and Visit Prep, sleep plans and check-ins, Cry insights results (the audio never leaves the device), birth-certificate details, early-intervention tracking and provider contacts, the names given to invitees, caregiver notes, the consent record (typed name, date, IP), push tokens, and feedback reports and screenshots. Technical data was corrected: no location is stored (the signup country check runs on the device), and "crash logs" was removed (no crash reporter ships). **Materiality:** the in-house view is a non-material clarification. Nothing new is collected and the policy now describes what was already happening, so there's no 30-day notice and no renewed VPC. Outside-counsel question #1 below. Checked against the code: pumping schedules, cry-result notes/corrections and invitee emails were left out of § 2 because nothing in the app writes them today. § 2 and § 7 still mention an optional child photo (`children.photo_url` exists, but there's no upload path), which over-discloses and is left as is.

**Verified on live (read-only, 2026-11-03):** `college_savings`, `health_insurance` and `life_insurance` have 0 rows, so "we never store account numbers" holds.

**App Store submission:** the privacy label in `docs/app-store-launch.md` § 4 matches Privacy § 2. Use Apple's Standard EULA, not a custom one. The review notes describe the microphone/camera use and the Anthropic direct notice.

**Demo account controls:** see the entry above, plus: the password lives only in App Store Connect and 1Password; after each review, delete partner invites the reviewer sent and re-seed if they tested Delete account; the `appreview@` inbox is monitored.

**Outstanding / for outside counsel:** (1) Are the § 2 additions a clarification or a material change? (2) Is 30 days' notice plus opt-in enough to end early access, including putting partner seats on hold? (3) Is a company-owned demo account that skipped VPC defensible, and does Apple Guideline 5.1.2(i) on third-party AI need an in-app permission beyond the direct notice?

**Code refs:** branch `claude/app-store-v1` (hash to fill in on merge).

## 2026-11-07 — Finance disclaimer names who to ask; "advisor" spelling

**Files:** `src/components/financial/AccountCard.tsx` (`NOT_ADVICE`), `src/pages/FAQPage.tsx`. **Reviewer:** in-house (parent session, founder-approved copy). **Risk:** Low.

The finance disclaimer shown on the Financial page (under the intro, below the cards, and in each expanded card) now reads "Educational, not financial or tax advice. For your situation, check with a tax professional or financial advisor." Before, it said it wasn't advice but didn't say who to ask. FAQ spelling changed from "adviser" to "advisor" to match Terms § 4. No change to what the feature collects, uses or recommends.

## 2026-11-15 — Sign Language "Request early access": requester email to the founder via Resend

**Files:** `supabase/functions/request-feature/index.ts`, `supabase/functions/_shared/requestFeature.ts`, `supabase/config.toml`, `supabase/functions/README.md`, `src/test/requestFeature.server.test.ts`. **Reviewer:** in-house (backend agent; not yet dispatched to the `legal` agent). **Risk:** Low.

**Trigger:** the Sign Language (Baby Signs) Flare+ program is hidden behind a "Request early access" button. Each tap calls the new `request-feature` edge function.

**Data flow:** the function verifies the caller's JWT, saves a `public.feedback` row (`user_id`, `message = "[Feature request] baby-signs"`) inserted as the user under the existing "Users can insert own feedback" RLS policy (no service-role key), then sends one email through **Resend** (an existing subprocessor) to the founder's inbox (`FEATURE_REQUEST_TO_EMAIL`, default `Matt@graceflare.com`). The email contains only the feature label, the requester's **account email** (also used as Reply-To), their **user id**, and a UTC timestamp. **No child data** is read or sent. Repeat requests for the same feature within 24 hours are neither saved again nor emailed. Logs carry the user id and Resend status code only, never the email address.

**Privacy page check (read, not edited):**
- § 2 already lists account email and "Feedback: what you write in a feedback report"; a feature-request row is a feedback row, retained and deleted with the account (`feedback` is in `_purge_user_data` / `delete_user_account()`).
- § 4 covers Anthropic only; nothing here goes to Anthropic. No change.
- § 5 lists "service providers ... (e.g. ... transactional-email vendor)"; `/subprocessors` lists Resend with data categories "Account email address, full name, and the body of the email being sent", which covers the account email + user id in the body. No new subprocessor, so no 30-day notice is triggered.
- Conclusion: **no Privacy-page change needed** while the email stays limited to account email + user id + feature + timestamp.

**P2 (optional):** the `/subprocessors` Resend *purpose* reads "parental-consent confirmations under COPPA, account notifications". An internal notification to Grace Flare about a user's request is arguably within "operating the service" rather than an account notification to the user. Consider widening the purpose to "... and internal notifications about requests you send us" at the next Subprocessors edit. Not blocking.

**Outstanding:** if the email ever gains child data (name, age, signs progress), re-review § 4/§ 5 and the COPPA direct notice first.

---

## 2026-11-22 — Solids Meal Plan: `generate-meal-plan` weekly AI meal ideas (ninth Anthropic edge function) + `meal_plans` table + `children.solids_method`

**Reviewer:** in-house (Claude `legal` pre-review, not legal advice; founder sign-off at merge). **Risk level:** Medium. It's the same processor and purpose already in the direct notice, but it is the first time Grace Flare's own functions send allergen status (health-adjacent) to Anthropic, it shows food suggestions for infants (choking / allergen safety), and the free plan reaches non-Flare+ accounts. Disclosures ship in the same PR as the function.

**What changed:**
- New edge function `supabase/functions/generate-meal-plan/` + helpers `supabase/functions/_shared/mealPlan.ts`. It is the ninth that calls Anthropic: briefing, weekly-insights, chat, extract-memory, generate-speech-class, visit-prep-questions, generate-activity-plan, generate-sign-plan, generate-meal-plan. `nutrition` persona + `MEAL_PLAN_INSTRUCTION`; `verify_jwt = true`. Gate, all checked BEFORE the paid call: caller Flare+ OR `child_owner_is_premium` (family-wide), OR no `meal_plans` row yet for the child (1 free plan per child); 409 if a stored week is on or after the requested week; 403 unless `partner_can_write(owner)`.
- Migration `20261122000000_meal_plans.sql`: `children.solids_method` (`blw` | `traditional` | `mix` | NULL) and `public.meal_plans` (one current row per child, UNIQUE child_id, upserted weekly with the caller's JWT; no DELETE policy; `meal_plans_guard_write` trigger lets week_start only move forward).
- Model output goes through a deterministic sanitizer: choking-hazard rules, under-12-month honey / cow's-milk-drink / added salt-sugar rules, an allergen keyword union with the declared allergens, an off-tone filter. Fewer than 3 surviving ideas -> 422, nothing stored.
- Disclosures: Privacy § 2 (AI plans bullet; tracking bullet names solids method and noted reactions), § 4 (feature list + Meal Plan data clause; the "name ... stays with us" sentence scoped to Sign Language + Meal Plan, which also fixes an existing over-broad reading), "Last reviewed" -> November 22, 2026; `/subprocessors` Anthropic purpose + dataCategories, "Last reviewed" -> November 22, 2026; FAQ (AI features, third parties, stored data); Terms § 3 (meal ideas named + food-safety responsibility sentence); CoppaDirectNotice "How we use it" names meal plans (best practice); `EXPORT_TABLES` gains `mealPlans`.

**Data sent to Anthropic (verified against code, `buildUserText`):** corrected age in whole months (4–36, floored); feeding method as fixed text; "already eats" = allergen slugs marked introduced and not reaction_noted; "leave out" = every other slug of the 9 (not introduced, in progress, or reaction noted); a fixed age-rule line. Not sent: child id, user id, name, DOB, gender, interests, notes, free text, which allergens had a reaction. The request is allowlist-rebuilt, slugs checked against the 9-slug list, body capped at 16 KB, and the body is never logged.

**Data minimization (16 CFR § 312.7):** like the sign plan, no first name. The model needs an avoid list, not the reason for it, so reaction status is folded into "leave out" and can't be told apart from "not yet introduced" or "in progress". Inputs are bounded enums / integers.

**Is the leave-out list health data?** Food-allergy reaction status is information about a health condition. Inside Grace Flare it was already collected (`allergen_introductions`, under VPC) and stays there. What reaches Anthropic is (a) not reasonably linkable to a child (no identifier, just age-in-months + a slug set) and (b) ambiguous about reactions by design. The disclosure is authorized and disclosed (Privacy § 4), so it is not a "breach" under the FTC Health Breach Notification Rule (16 CFR § 318, as amended 2024). The stored `meal_plans.plan` records, per idea, which allergens it contains (implying tolerated allergens): derived health-adjacent data tied to child_id, held under the same RLS / deletion / export regime as the allergen logs it comes from.

**Retention / deletion:** one current plan per child, overwritten weekly. Kept until the child is deleted (`child_id ON DELETE CASCADE`) or the account is (`parent_id ON DELETE CASCADE` from `auth.users`, reached by `delete_user_account()` / `_purge_user_data()` and therefore by the 24-month inactive purge); no purge-function edit. No Storage objects. Flare+ lapse deletes nothing. Included in Export My Data (`mealPlans`). Anthropic-side retention as in Privacy § 4.

**Subprocessor / DPA:** Anthropic, PBC — not a new subprocessor; no 30-day notice under Privacy § 5. DPA accepted 2026-05-08 covers the flow; no-training basis unchanged.

**RLS:** SELECT owner or `has_partner_access`; INSERT/UPDATE `partner_can_write(parent_id)` + EXISTS owner binding on `children` (explicit WITH CHECK on UPDATE); no DELETE (keeps the weekly limit and free-plan marker honest). Viewers can read, not generate.

**COPPA analysis:** same processor and purpose ("AI-assisted ... weekly plans") already in the signed direct notice; allergen and feeding data already collected under VPC; `solids_method` is a feeding preference within the noticed "feeding" category; less identifying than most existing flows. Non-material change under 16 CFR § 312.5(a)(1); no renewed VPC and no new direct notice, following the 2026-07-19 Activities, 2026-08-28 Baby Signs and 2026-10-06 sign-plan entries. Difference from the sign plan: first health-adjacent category (allergen status) Grace Flare itself sends to Anthropic — hence Medium, and hence question 1 below for outside counsel.

**Safety / liability:** Terms § 3 names AI meal ideas and adds a food-safety responsibility sentence; every plan view shows the footer (AI-made, allergen check, safe texture, upright, supervision, pediatrician for allergens, 911).

**Code refs:** PR #320 (commit hash at merge).

**Follow-ups:**
1. Server trusts client-supplied allergen lists; a stale offline cache could mark a reaction allergen as "already eats". Derive both lists server-side from `allergen_introductions` under the caller's RLS. P1 (safety) — targeted for this PR.
2. Allergen keyword gaps for composite foods (pesto, teriyaki, Worcestershire, aioli, bechamel, naan, udon, seitan, panko, breaded, granola, pretzels, teething rusks, brioche / challah, Nutella, buttermilk, fortified cereal). P1 — targeted for this PR.
3. Choking-hazard gaps vs AAP / CDC list (raisins / dried fruit, seeds, whole cherries / olives with pits, meat / cheese cubes or chunks, celery, raw peas, corn, fish with bones). P1 — targeted for this PR.
4. Stored plans re-checked against the CURRENT allowed allergen set on every render; footer on every plan view. P0 for the UI pass.
5. Anthropic error body logged on non-OK responses (request-describing, not child data). Log status + length only. P2.
6. Existing over-disclosure: Privacy § 4, `/subprocessors` and CLAUDE.md still list "briefing" though the 2026-10-12 entry says the Home briefing was removed. Low risk; clean up separately.
7. Outside counsel (when commissioned): (a) is sending allergen status (even ambiguous) to an already-disclosed AI processor a material change under § 312.5(a)(1) or a separate-consent disclosure under § 312.5(a)(2)? (b) WA My Health My Data Act / CT / NV consumer-health-data notice and consent for allergen-derived data; (c) adequacy of the footer + Terms § 3 against negligence / product-liability claims for an AI food idea.

### 2026-11-22 (addendum) — Meal Plan moves to a curated food catalog; data sent to Anthropic narrows

**Reviewer:** in-house (founder decision; parent Claude applied the disclosure redlines). **Risk level:** Medium → lower within Medium.

**Why:** QA showed the keyword filter could not reliably catch hazards in free-text model output. Founder chose a curated catalog (102 foods, drafted by the `nutrition` advisor against AAP / CDC / WHO / FDA-EPA fish guidance; `supabase/functions/_shared/foodCatalog.ts`). The model now picks 1–3 catalog slugs per idea; allergen tags and age-banded baby-led / spoon-fed prep shown to parents come from the catalog verbatim, never model prose. Model-written name / tip / intro still pass the keyword filter as a second layer.

**Data flow change (verified against code):** the two allergen-slug lists are no longer sent. Anthropic now receives corrected age in months, solids method, and the eligible catalog foods (slug, name, category, iron-rich marker) — foods whose catalog allergens are all introduced with no reaction. No allergen names, no reaction detail, no child identifiers. Allergen status is now derived server-side from `allergen_introductions` under the caller's RLS (closes follow-up 1 above); client-sent lists are ignored. Eligibility still implies which allergens are tolerated, so the health-adjacent analysis above stands, but the signal is weaker and indirect.

**Disclosures updated:** Privacy § 4 Meal Plan clause, `/subprocessors` Meal Plan data categories, FAQ (AI features + third parties), CLAUDE.md AI-provider bullet.

**Follow-ups closed:** 1 (server-side derivation), 2–3 (largely mooted — allergens and prep now come from the catalog), 5 (error body no longer logged).

**New follow-ups:**
1. Registered pediatric dietitian review of the catalog before or soon after launch (portion sizes for strawberries / raspberries at 6–8 mo, squashed legumes at 12+, peanut dose and the NIAID high-risk-infant path, arsenic / mercury frequency limits, brand-variable allergen tags for infant cereal and tortillas). Founder decision pending.
2. Outside-counsel questions in the parent entry remain open.

### 2026-11-22 (addendum 2) — Final QA corrections: AI picks foods only; disclosure wording fixed

**Reviewer:** in-house (founder decision + final QA finding). **Risk level:** Medium (unchanged).

**Correction to addendum 1:** it said "no allergen names" are sent to Anthropic. That was wrong. QA printed the real prompt: the eligible-food list includes names such as "Smooth peanut butter (thinned)", "Scrambled egg", "Plain whole-milk yogurt", "Salmon", so Anthropic can read which allergens the child tolerates directly from the food names. Treat this as allergen-tolerance status sent directly (not identifiable to a child: no name, id or DOB). What is still not sent: a separate allergen list, any reaction detail, or whether a food was excluded because of a reaction vs. not yet introduced. Privacy § 4, `/subprocessors` and CLAUDE.md reworded to say exactly this. FAQ wording was already accurate.

**Founder decision — AI picks foods only:** QA showed the model-written meal name, serving tip and intro could still name off-list hazard foods ("Hot dog pieces") or contradict catalog prep ("Cut the grapes in half"). The model now returns only meal slot + 1–3 catalog slugs per idea. Meal names are built from catalog names, the intro is fixed copy, and serving tips are removed. The client rebuilds name and prep from the catalog on every render, so stored text never displays. Privacy § 4 now states the AI only chooses which foods go together.

**Outside-counsel question 1 (above) now reads:** is sending allergen-tolerance status (via food names) to an already-disclosed AI processor a material change under § 312.5(a)(1), or a separate-consent disclosure under § 312.5(a)(2)?

### 2026-11-22 (addendum 3) — Privacy § 4 precision
Privacy § 4 now reads "The AI only chooses which foods go together and at which meal" (QA: the model also picks the meal slot from a fixed list). Non-material wording precision; no data-flow change. Plan view also shows a fixed line for babies under 12 months that breast milk or formula is still the main food (standard AAP guidance, not model text).

### 2026-11-22 (addendum 4) — Solids avoid list (`child_food_avoidances`), Log solids catalog link (`feeding_logs.food_slug`), MCP `get_food_avoidances`

**Reviewer:** in-house (Claude `legal` pre-review, not legal advice; founder sign-off at merge, PR #322 adds migration `20261122100000_child_food_avoidances.sql`). **Risk level:** Low–Medium overall. No new recipient, nothing new to Anthropic. Medium item: MCP expansion to existing grants without re-consent (founder-accepted risk, below).

**What changed:**
- New child-scoped table `public.child_food_avoidances`: exactly one of `food_slug` (catalog slug) or `custom_food` (parent free text, 1–80 chars); `reason` `reaction` | `preference`; optional `note` (≤ 500 chars); optional `source_feeding_log_id` (same-child log only, guard trigger; ON DELETE SET NULL); `retry_dismissed_at`; `created_by` (pinned to `auth.uid()`, immutable). Child-pivot RLS: SELECT `can_access_child`; INSERT/UPDATE/DELETE `can_write_child` (viewers read-only); anon no privilege (asserted in the migration).
- New column `feeding_logs.food_slug` (nullable catalog link from the Log solids autocomplete; free text still allowed).
- `generate-meal-plan` excludes avoided catalog slugs (any reason) server-side under the caller's RLS, failing closed on a read error. `custom_food` rows are record-only and never filter the plan; the UI says so.
- Export My Data gains `foodAvoidances`. Pediatrician PDF gains "Foods you're leaving out" (reactions first, capped at 40; reason label "Reaction noted by parent"; an explicit line if the list couldn't load, never a silent empty list).
- MCP: new RLS-bound tool `get_food_avoidances` (SECURITY INVOKER; `created_by` not returned). Category relabelled "Allergens" → "Allergens and avoided foods" (`src/lib/mcpReadCategories.ts`), which updates `/mcp-consent` and `/subprocessors`.
- Log solids can write allergen-tracker exposures / reactions (existing tables) only after an explicit confirm, written on Save at the final meal time; reaction severity is parent-picked (no default).
- Emergency guidance: the Log solids reaction step shows `CALL_911` unchanged. A narrowed cough wording was proposed and **withdrawn** before merge (R7).
- Disclosures: Privacy § 2 tracking bullet; Privacy § 4 Meal Plan sentence and `/subprocessors` Meal Plan categories (precision); CoppaDirectNotice "What we collect"; FAQ stored-data answer. "Last reviewed" stays November 22, 2026 on Privacy and Subprocessors (update to the merge date if merged later); "Effective" unchanged (non-material per Privacy § 10). Terms unchanged.

| # | Item | Risk | Resolution |
|---|---|---|---|
| R1 | Privacy § 2 didn't name the avoid list or the solids catalog link | Medium (§ 5 completeness) | Redlined, same PR |
| R2 | Privacy § 4 / `/subprocessors` implied only two reasons a food is missing | Low | Precision redline, same PR |
| R3 | Direct notice "What we collect" didn't name avoided foods | Low | Enumeration added for new signers; no re-notice (COPPA analysis) |
| R4 | Existing MCP grants get `get_food_avoidances` without re-consent | Medium | Founder-accepted risk (below); follow-up 1 |
| R5 | Free text (`custom_food`, `note`) in a child-scoped table | Low | Same posture as `feeding_logs` description/notes; length-capped; no Anthropic egress |
| R6 | Deletion / purge / export coverage | Low | Verified: `child_id ON DELETE CASCADE`; `_purge_user_data` deletes children → cascades; inactive purge same path; partner deletion nulls `created_by`; export key `foodAvoidances` |
| R7 | Narrowed 911 cough wording on Log solids | Medium (safety / negligence) | **Resolved: withdrawn.** `CALL_911` shown unchanged; locked by tests in `allergenService.test.ts` and `FeedingLog.solidsFood.test.tsx`. Gag-vs-choke distinction lives only on the How to serve sheet |
| R8 | "Stays out" copy could imply allergen-wide exclusion when only the slug is excluded | Medium (reliance) | **Resolved:** the allergen confirm step now says adding it "leaves every food with {allergen} out of your meal ideas" (true: reaction_noted removes the allergen from the eligible set) |
| R9 | PDF "Reaction" could read as a diagnosis | Low | **Resolved:** "Reaction noted by parent" |
| R10 | Allergen-tracker writes from Log solids | Low | Explicit confirm, written on Save, existing tables, already disclosed in § 2 |

**Data sent to Anthropic:** unchanged in kind. The model sees eligible catalog foods minus avoided slugs. The avoid list, its reasons, notes and custom foods are never sent. A missing food is now ambiguous among three causes, which is weaker than before. Addendum 2's analysis (food names reveal tolerated allergens) stands. No new subprocessor; no § 5 30-day notice; DPA of 2026-05-08 covers the flow.

**COPPA analysis:** parent-entered feeding and allergen data, within "feeding" and "allergens" already in the signed direct notice under email-plus VPC; same uses; no new third-party recipient. Non-material under 16 CFR § 312.5(a)(1), following the 2026-07-19 Activities and 2026-08-28 Baby Signs precedents: enumeration updated for new signers, no renewed VPC, no re-notice. Minimization (§ 312.7) and retention (§ 312.10) follow the child record; removal is parent-controlled; preference rows don't auto-expire ("Try again?" is a dismissible nudge).

**HIPAA / health-breach:** no change to HIPAA applicability. Reaction rows are consumer health information under the FTC Health Breach Notification Rule (16 CFR Part 318), held under the same RLS / deletion / export regime as `allergen_introductions`.

**Accepted risk (founder decision, 2026-11-22): existing MCP grants receive `get_food_avoidances` without re-consent.**
- *Decision:* grants made when the consent screen read "Allergens" get the new tool on their existing `child:read` grant. New connections see "Allergens and avoided foods".
- *Rationale:* same category of allergy data, limited to the parent's own children, delivered to the parent's own Claude; label updated for new connections.
- *Reviewer note:* the rationale fits `reaction` rows. It is weaker for `preference` rows, `custom_food` and `note` text, which go beyond an "Allergens" label. FTC § 5 has treated retroactive material changes as needing affirmative consent (In re Gateway Learning, 2004; In re Facebook, 2011 order). Risk is reduced because the recipient is the parent's own Claude at the parent's direction, the grant is revocable, access is RLS-bound, Privacy § 4 describes reading "your child's logs" generally, and nothing reaches Anthropic as our processor. Residual risk: Medium-low. Copies read into a parent's Claude aren't removed by deletion in Grace Flare (Privacy § 4 already says so).
- *Owner:* founder. *Revisit:* when outside counsel is commissioned, or before any future MCP tool is added to existing grants. Not standing precedent.

**Follow-ups:**
1. (P2) One-time in-app line in Settings → Connect to Claude for parents with a pre-2026-11-22 grant: "Your connected Claude can now also read the foods you're leaving out for your child. You can disconnect at any time." Record the count of affected active grants here.
2. (P2) Nutrition review of the serve shapes (incl. new `palm-chunk`), the 9 drawings, and copy added outside the approved set.
3. (P2, pre-existing) Direct notice "What we collect" omits growth, temperature, vaccinations, visits, cry results and birth-certificate details listed in Privacy § 2 (2026-11-03). Reconcile at the next direct-notice edit.
4. Outside counsel (when commissioned): (a) does adding a read tool to an existing parent-directed MCP grant need fresh affirmative consent under § 5 or § 312.5(a)(1)? (b) WA MHMDA / CT / NV: is a parent-noted food reaction "consumer health data" needing separate consent?

### 2026-11-23 (addendum 5) — R4 closed: Connect to Claude has no live grants

Founder confirmed Connect to Claude is not in service yet. Verified read-only on live 2026-11-23 after the #322 deploy: `mcp_authorization_grants` 0 rows, `mcp_access_tokens` 0, `mcp_clients` 0. No parent ever consented under the old "Allergens" label, so no grant was widened. Every future connection will see "Allergens and avoided foods" on the consent screen before it's granted.

- **R4** (addendum 4): closed, not applicable. The accepted-risk record is moot.
- **Follow-up 1** (Settings notice for pre-existing grants): closed, not needed.
- **Follow-up 4(a)** (outside counsel on adding a tool to existing grants): closed for this change. Founder decision: no counsel review needed. Revisit only if a tool is ever added after connections are live.
- Still open, unchanged: follow-up 3 (direct-notice reconciliation, pre-existing) and 4(b) (state health-data laws), for whenever outside counsel is commissioned per the CLAUDE.md triggers.

---

## 2026-11-28 — P0 closed: account-deletion Storage purge verified end-to-end (production)

**Files:** none changed in code. `CLAUDE.md` (P0 list), `docs/app-store-launch.md` (founder checklist). **Reviewer:** in-house (parent Claude, driving the app with Playwright at the founder's request). **Risk:** Low. Closes the "Account-deletion Storage purge end-to-end test" P0 opened at the May 2026 badge flip.

**What was tested:** the deletion promise in PrivacyPage § 8. There is no separate dev project (the only Supabase project is production), so the test ran on production with throwaway accounts, created and deleted within the session.

1. Two test accounts were created through the real signup → confirmation email → typed-name COPPA direct notice → second consent email → `/vpc-confirm` flow, and each added a child.
2. A 1×1 PNG was uploaded to account A's `milestone-photos/{uid}/purge-test.png` using that account's own session (Storage RLS allowed the owner upload). Account B held a pending co-parent `partner_invitations` row.
3. Read-only SQL before deletion: A had 1 child and 1 Storage object; B had 1 child and 1 invite.
4. Each account was deleted from the UI (Profile → Delete Account → confirm), which calls the `delete-account` edge function. Both were signed out to `/auth`.
5. Read-only SQL after deletion: `auth.users` 0, `profiles` 0, `children` 0, `partner_invitations` 0, and `storage.objects` 0 for both uids.

**Conclusion:** the Storage purge works on the project's current tier. PrivacyPage § 8 deletion language stands, unchanged. `feedback-screenshots/{uid}/*` goes through the same edge-function code path but had no object in this test, so it was not exercised directly.

**Also verified (VPC, 16 CFR § 312.5(b)(2)(ii)):** the three manual "before VPC gates production traffic" steps in CLAUDE.md are in effect. "Confirm email" is on (signup returned no session), the Resend domain `graceflare.com` is verified, and `send-vpc-email` sent email #2 immediately after the typed-name attestation. The child INSERT was unlocked only after `/vpc-confirm`.

**Side findings (not legal changes, tracked elsewhere):**
- The delete-account failure toast pointed users at `support@babysteps.app` (old brand, wrong domain). Being fixed to `support@graceflare.com` in the onboarding-fix PR. A deletion-request user hitting an error must be given a working contact, so this matters for the § 7/§ 8 rights promises.
- Supabase Auth's email rate limit refused a third signup within about five minutes (`over_email_send_rate_limit`). The refused signups were rolled back (no auth.users row), so no unconfirmed-account data was retained. The founder is raising the limit; tracked in `docs/app-store-launch.md` § 1.
- The test emails went to a plus-alias of the founder's own inbox. No third-party personal data was involved.

**Still open (unchanged):** confirmation with Supabase support that SECURITY DEFINER `auth.users` deletion is supported on the project's tier (deletion did succeed in this test); email confirmation of deletion completion (Privacy § 8 promise) via a Resend step.

---

## 2026-11-30 — Consent, inactivity and visit-reminder emails restyled to the Grace Flare template (copy unchanged)

**Files:** `supabase/functions/_shared/emailLayout.ts` (new), `supabase/functions/_shared/emailTemplates.ts` (new), `supabase/functions/send-vpc-email/index.ts`, `supabase/functions/inactive-account-purge/index.ts`, `supabase/functions/send-visit-reminder-email/index.ts`, `src/test/emailLayout.server.test.ts`. **Reviewer:** in-house (parent Claude; backend agent built it, QA agent reviewed). **Risk:** Low.

**Why:** the COPPA email-plus consent email (#2) was an unbranded white page with a blue button. It arrived about 30 seconds after the fully branded signup email (#1). At a mandatory consent step, a mismatched email looks like phishing and risks parents not completing verifiable parental consent. The founder approved matching all three edge-function emails to `supabase/email-templates/confirm-signup.html`.

**What changed (HTML only):**
- Layout and colours now match the signup email: app icon, white card on cream, teal button.
- Subjects and plain-text bodies are unchanged.
- The visible HTML wording is unchanged except:
  - (a) Each email's footer now carries the entity's postal address, "Grace Flare LLC · 8 The Green, Suite A, Dover, DE 19901" (the same line the signup email already shows).
  - (b) The "Grace Flare LLC — " prefix was dropped from each HTML footer contact line, because the entity is named on the address line directly above (founder-approved 2026-11-29). Nothing is removed:
    - consent email: "Children's-privacy questions: coppa@graceflare.com";
    - inactivity email: "Privacy questions: privacy@graceflare.com";
    - visit reminder: "Questions: hello@graceflare.com".

    The plain-text bodies keep their original lines.
- No change to the COPPA notice language, the 72-hour expiry wording, the 30-day pending-account deletion statement, or the consent flow and tokens.
- **Inactivity email (Privacy § 8 retention):** wording and warn/purge schedule unchanged. The new layout rejects non-http(s) link targets. If that ever happens (e.g. a misconfigured `APP_URL`), it counts as a failed send: the account is not stamped as warned, so it can't be purged without a warning, and the other accounts in the run are unaffected. The live `APP_URL` is `https://graceflare.com`; consent emails received on 2026-11-29 link there.

**Privacy page check (read, not edited):** no new data is collected or sent. Resend's data categories on `/subprocessors` (account email, name, email body) still cover these emails. No Privacy, Terms or Subprocessors change is needed.

**Security note:** every dynamic value is now HTML-escaped in one shared helper, and link targets must be http(s). Previously the visit reminder escaped user-controlled names only. Derived values (dates, the visit-type label, server-built URLs) are now escaped too.

---

## 2026-12-06 — Self-serve single-child deletion: Privacy / FAQ / direct-notice copy

**Reviewer:** in-house (legal agent pre-review; founder approved the feature 2026-10-14). **Risk level:** High → resolved in copy (policy and signed direct notice named a non-existent "Profile → Manage Child Data" control; § 9 promised child-record file deletion with no self-serve path). Not a material change under Privacy § 11 or 16 CFR § 312.4(b): adds a deletion path, no change to collection, use or disclosure. No renewed VPC.

**What changed:**
1. App: the account owner can delete one child (child switcher → Edit Child → "Delete {name}'s profile" → type first name → confirm; also from the child context page). Child-scoped rows cascade immediately (all FKs to `children` CASCADE since `20261006010000_child_delete_cascade_gaps.sql`). Partners cannot delete (owner-only DELETE policy, `20261008010000`; `protect_child_owner`, `20261014120000`). Account deletion unchanged.
2. Privacy § 9: child delete = linked records immediately; legacy account-level milestone photos (1 object on live, feature retired 2026-06-21) remain until account deletion or a rights request; account delete = 7 days records / 30 days files; backups ≤30 days for both.
3. Privacy § 7 parental rights, § 8 Deletion bullet, FAQ delete Q&A, CoppaDirectNotice "Your rights": real paths (Export My Data; Edit Child delete; Delete Account; coppa@).
4. ChildContextPage "Manage child data" self-link replaced by an owner-only "Edit or delete {name}'s profile" button.
5. ProfilePage delete-failure toast: the old support@babysteps.app address was already replaced on main (now support@graceflare.com, with the error logged); no change in this PR.
6. PrivacyPage "Last reviewed" → December 6, 2026; § 11 wording aligned. Effective date unchanged.

**Closes:** 2026-10-07 follow-up 4 ("Manage Child Data" names a non-existent control); 2026-10-12 P1 (child-record deletion promised with no self-serve path).

**Code refs:** PR #298. Fill in the merge hash.

**Follow-ups:**
1. Purge or return the single legacy milestone-photos object (email owner, offer export), then drop the § 9 legacy-photo sentence. P2.
2. Stamp a direct-notice version with the COPPA attestation, so records show which notice text a parent signed. P1. **Closed by PR #300** (`coppa_direct_notice_version`).
3. Historical chat rows with `child_id IS NULL` survive single-child deletion (removed on account deletion); copy says "records linked to that child". Decide whether to purge. P2.
4. Optional courtesy email to existing parents with the corrected rights paths.

---

## 2026-12-06 — COPPA typed-name signature and direct-notice acknowledgement written by the server only

**Reviewer:** in-house (founder approved finishing the P0, 2026-10-14; Claude `backend`, live state checked with read-only SQL). **Risk level:** High (a signed-in parent could forge, backdate or overwrite the "plus" step of email-plus VPC, 16 CFR § 312.5(b)(2)(ii), and the § 312.4(c) direct-notice acknowledgement) → fixed in code, **not applied**. **Merging applies `20261206000000_coppa_attestation_rpc.sql` to production and needs founder approval first.**

**What was wrong.** `20261014120000` locked the `vpc_*` / `data_consent_*` columns but had to leave `coppa_direct_notice_acknowledged_at`, `coppa_attestation_signed_name`, `coppa_attestation_signed_at` and `coppa_attestation_ip` writable, because `CoppaDirectNotice.tsx` wrote the first three with a client `profiles.update()` and a client timestamp. Any signed-in parent could PATCH them through PostgREST. `coppa_attestation_ip` was never written at all.

**What changed.**
1. New RPC `public.sign_coppa_direct_notice(p_signed_name text, p_notice_version text)` (SECURITY DEFINER, `search_path` pinned, EXECUTE for `authenticated` only). It requires a signed-in caller, trims and collapses whitespace in the name, requires at least two words, caps it at 200 characters, rejects control characters, and stamps the acknowledgement and signature with server `now()` and the request IP (`cf-connecting-ip`, else the first `x-forwarded-for` hop; NULL if it does not parse). The IP is best-effort evidence, not proof of identity.
2. **The first signature is the legal record.** A second call changes nothing and returns the stored record (`already_signed = true`). No flow re-shows the notice once it is acknowledged (AddChildDialog and OnboardingWizard step 5 both check `coppa_direct_notice_acknowledged_at`). A profile acknowledged before the 2026-05-08 typed-name step can sign once, and keeps its original acknowledgement time.
3. `protect_profile_server_columns` also rejects client changes to the four `coppa_*` columns and `coppa_direct_notice_version`, and now fires on INSERT as well, so the "insert own profile" policy cannot be used to create a profile row with forged consent or VPC values. Server paths (`handle_new_user`, the RPCs, `service_role` edge functions) are exempt as before.
4. `CoppaDirectNotice` calls the RPC instead of updating the profile.
5. **Notice-version stamping.** New column `profiles.coppa_direct_notice_version` (nullable, 1–32 characters of `[0-9A-Za-z._-]`, enforced by a CHECK). The RPC takes `p_notice_version` and stamps it in the same once-only update, so each signature records which direct-notice text the parent saw. The client sends `COPPA_DIRECT_NOTICE_VERSION` (`"2026-12-06"`, the notice text as corrected by PR #298, which merges first), exported from `CoppaDirectNotice.tsx`; **bump it whenever the notice text changes**. The column is guarded by the same trigger (a client INSERT must leave it NULL, and a client UPDATE cannot change it) and is included in Export My Data (`exportUserData.ts`). **NULL on a signature means it predates versioning: the notice text as of 2026-05-08 (v1).** That covers the 2 existing live signatures.

**Existing records: no backfill, by decision.** Live on 2026-10-14: 2 profiles carry a typed-name signature, 1 has an acknowledgement with no signature (pre-2026-05-08), 0 have an IP. Those values were written by the client and stay as they are; we do not fabricate server timestamps, IPs or notice versions for them (their `coppa_direct_notice_version` stays NULL = v1 text of 2026-05-08). All look like pre-launch / founder test accounts (see the 2026-10-12 table).

**Tested.** Local Postgres 16 with the live `profiles` columns, RLS policies and the `20261014120000` trigger: each of the four columns rejects a client UPDATE; a client INSERT with a consent value is rejected; unrelated columns still update; the RPC stamps all four with server time and the forwarded IP; a second call is a no-op; a legacy acknowledgement keeps its timestamp; bad headers store a NULL IP; the notice version is stamped once, a second call with a different version leaves it unchanged, empty / over-32 / bad-charset versions are rejected, and the client cannot set the version by UPDATE or INSERT; anon gets `permission denied`; applying the file twice is a no-op. Component test `src/components/__tests__/CoppaDirectNotice.test.tsx`.

**Disclosures.** No change to Privacy, Terms, FAQ or `/subprocessors` wording. Privacy already describes the typed-name signature; recording the IP alongside it is evidence for that existing step, not a new purpose.

**Closes** follow-up 4 of the 2026-10-12 entry, together with `20261014120000`; and follow-up 2 of the 2026-12-06 single-child deletion entry above (direct-notice version stamped with the signature).

**Code refs:** `supabase/migrations/20261206000000_coppa_attestation_rpc.sql`, `src/components/CoppaDirectNotice.tsx`, `src/lib/exportUserData.ts`, `src/components/AddChildDialog.tsx`, `src/components/OnboardingWizard.tsx`, `src/integrations/supabase/types.ts`, `src/components/__tests__/CoppaDirectNotice.test.tsx`. Fill in the merge hash.

**Follow-ups:**
1. After merge: on live, confirm `has_function_privilege('anon', 'public.sign_coppa_direct_notice(text, text)', 'EXECUTE')` is false and `authenticated` is true, and the trigger is `BEFORE INSERT OR UPDATE`. After the next real Add Child, confirm the profile has a server `coppa_attestation_signed_at` and `coppa_direct_notice_version`, and a non-null `coppa_attestation_ip` (if the IP is NULL, PostgREST is not forwarding either header and the IP source needs another look). P0 at merge.
2. An older bundled iOS build still sends the direct `profiles.update()` and will get "profile server columns are read-only" at Add Child until it is updated. P1.

---

## 2026-12-06 — Feedback screenshots repaired: private bucket, path not public URL

**Reviewer:** in-house (founder asked to fix feedback screenshots; Claude `backend` + `frontend`, live state checked with read-only SQL on 2026-12-06). **Risk level:** Medium (the dialog asked for a public URL to a file that could show a child's data) → fixed in code, **not applied**. **Merging applies `20261206010000_feedback_screenshots_private.sql` to production and needs founder approval first.**

**What was wrong.** Attaching a screenshot to feedback has never worked on production. `20260407000003_feedback_screenshots.sql` (a **public** bucket, an INSERT policy, `feedback.screenshot_url`) is recorded in `schema_migrations`, but its bucket, INSERT policy and `screenshot_url` column do not exist on live; why it never took effect is unknown. Only the SELECT policy from `20260416000000` exists. (`schema_migrations.statements` is NULL for this row, but that proves nothing: the CI migrate job also records only version and name. A spot check of 13 tables and 9 columns from the same era found them present.) So every upload failed (no bucket, no INSERT policy). No screenshot was ever stored: live has 0 objects in `feedback-screenshots` and 1 feedback row with no screenshot column. Had it worked as written, the dialog would have saved a public, unauthenticated URL to each screenshot.

**What changed.**
1. Bucket `feedback-screenshots` created **private** (`public = false`), 5 MB limit, images only (PNG, JPEG, WebP, HEIC, HEIF, GIF). If a public bucket of that name ever exists, the migration switches it to private.
2. `storage.objects` policies, `authenticated` only and limited to the user's own `{uid}/` folder: upload, view, delete (delete lets the app remove the upload if the feedback row fails to save). No update policy, no anon or public access.
3. `public.feedback.screenshot_path` stores the object **path** (`{user_id}/{file}`), never a URL. A CHECK requires the path to sit in the row owner's folder and caps it at 255 characters. Feedback RLS is unchanged (insert and read your own only).
4. `FeedbackDialog` uploads to the private bucket, stores the path, enforces the same 5 MB / image-type limits with plain-language errors, and removes the upload if the feedback row fails to save.
5. Screenshots are viewed by the founder in the Supabase dashboard (service role), not by URL.

**Deletion and export.** Account deletion (`delete-account`) and the inactive-account purge already remove `feedback-screenshots/{uid}/` (`supabase/functions/_shared/storagePurge.ts`) and the `feedback` rows (`_purge_user_data`). Export My Data selects `*` from `feedback`, so `screenshot_path` is included; the image file itself is not bundled into the export (same as other Storage files).

**Disclosures.** No change to Privacy, Terms, FAQ or `/subprocessors`. Privacy § 2 already lists "what you write in a feedback report, and any screenshot you attach"; storage stays with Supabase, an existing subprocessor.

**Tested.** Local Postgres 16 with a stubbed `storage` schema: applying the file twice is a no-op; a pre-existing public bucket is switched to private; a user can upload, read and delete only in their own folder; uploads outside it, to the bucket root, or by anon are rejected; UPDATE affects 0 rows; a `screenshot_path` in another user's folder, a URL, a `..` path or an over-255 path is rejected; the end-of-file assertions fail when the bucket is public or an anon policy exists. Live permissions checked read-only: `postgres` can insert into `storage.buckets` and create `storage.objects` policies (`supautils.policy_grants`).

**Code refs:** `supabase/migrations/20261206010000_feedback_screenshots_private.sql`, `src/components/FeedbackDialog.tsx`, `src/components/__tests__/FeedbackDialog.test.tsx`, `src/integrations/supabase/types.ts`. Fill in the merge hash.

**Follow-ups:**
1. After merge: on live, confirm the bucket is private with the 5 MB limit, the 3 policies exist, and `feedback.screenshot_path` exists; then send one feedback with a screenshot from a test account and confirm the object lands under `{uid}/` and the row holds the path. P0 at merge.
2. Other early migrations could in principle have the same gap (recorded but objects missing). A spot check found two unreferenced columns absent (`financial_checklist_items.sponsor_name`, `speech.flag_at_months`), neither used in `src/`. A sweep comparing each early migration file's objects with live is optional. P3.

## 2026-12-09 — Offline launch: automatic sign-out keeps the phone's unsynced logs; Supabase request timeouts

**Reviewer:** in-house (founder report: the iOS app sat on "Loading..." with no or weak signal; Claude `frontend`, QA pass on `cd67a67`). **Risk level:** Low → fixed in code. No policy text changed. No migration.

**What changed.**
1. **Opening offline.** On the native app, `useAuth` now starts from the session supabase-js already stored on the phone, so the app opens from its on-device copy without waiting on the network. Nothing new is stored, and the § 10 persisted-data list is unchanged.
2. **Automatic sign-out no longer deletes the on-device copy.** When the session ends on its own rather than because you tapped Sign out, `OfflineQueryProvider` now clears only the in-memory data and keeps the phone's persisted copy, including logs that haven't uploaded. Causes include a token refresh the server rejects (for example, a refresh token reused after iOS killed the app mid-refresh), a sign-out-everywhere from another device, or a session timebox. Before this, that path deleted the persisted copy, including unsynced logs, with no warning. That contradicted § 10's "If any logs haven't uploaded yet, we warn you first." The copy is read back only under the same account. If a different account signs in on the phone, the previous account's copy is deleted (`removeOtherUsersCaches`). If the phone's storage can't be listed at that moment, the copy is left on the phone unread until a later sign-in can list and delete it; it is never shown to or replayed under the other account. A read of the copy that finishes after its session has already ended is discarded rather than loaded.
3. **Still wiped:** explicit Sign out (`useAuth.signOut` → `clearDeviceStore`), Delete Account (goes through sign-out), and an account found deleted on the server (`clearForRemovedAccount`).
4. **Request timeouts.** Supabase REST requests now give up after 10 s and auth requests after 8 s (`src/lib/fetchWithTimeout.ts`). Storage and edge functions are exempt. This applies **on the web too**, not only the native app. A timed-out offline log stays queued and is never recorded as a failed sync.
5. **Restore time-box.** If reading the on-device copy hangs (an iOS IndexedDB failure), the app opens without it after 5 s and doesn't overwrite or delete the unread copy that session. New logs from that session can't be saved to the phone, so while any are waiting to upload the sync banner says "Keep the app open until your logs upload."

**Disclosures.** § 10's wording is unchanged: "Signing out removes it. If any logs haven't uploaded yet, we warn you first" describes a user-initiated sign-out, which still behaves exactly that way. An automatic sign-out leaves the copy in the app's private storage on the device, covered by the same § 10 description. It's removed on the next explicit sign-out, a sign-in by a different account, or deletion.

**Code refs:** `src/hooks/useAuth.tsx`, `src/components/OfflineQueryProvider.tsx`, `src/lib/offlineCache.ts`, `src/lib/fetchWithTimeout.ts`, `src/integrations/supabase/client.ts`, `src/components/DashboardLayout.tsx`; PR #336, merged as `b9d8a7c` (2026-12-09).

**Follow-ups:** none for policy text. P3: if a phone's last account never signs in again, its on-device copy stays until the app is deleted or another account signs in. The 24-month inactive-account purge removes the server copy but can't reach the phone. This was already the case when an expired session was never resumed.

---

## 2026-12-09 — Baby Future Fund, Phase 1 backend: gift pages, gift log, gift videos

**Reviewer:** in-house (founder approved spec 003 and its plan, #334 and #335; Claude). **Risk level:** Medium (first logged-out data entry point, and data from people who aren't users), mitigated below. **Merging applies `20261209200000_baby_future_fund_gifts.sql` to production and deploys the `gift-page` edge function. It needs founder approval first.**

**What this PR adds (backend only, no screen yet).**
1. `public.gift_pages`: one public gift page per child, with a display name the parent chooses, an optional note, ways to give (529 gift code and plan name, Venmo handle, PayPal.me name, "ask me directly"), and a 256-bit link token. Written only through three RPCs that require the child's owner or an active co-parent, and Flare+.
2. `public.gifts`: the gift log. Fields: giver name, optional email, amount, occasion, message, optional video path, Received / Thanked / Moved, and a submitter hash for rate limiting. The hash is an HMAC of IP and page; the raw IP is never stored, and the hash is nulled after 7 days by a daily cron.
3. Private Storage bucket `gift-videos` (100 MB, MP4 / WebM / QuickTime), under `{owner_uid}/{child_id}/{gift_id}.{ext}`. Only the owner and co-parents can read or delete. No client upload: uploads use one-time signed URLs issued by the edge function.
4. Edge function `gift-page` (`verify_jwt = false`). It is the only way a logged-out visitor reaches this data. It returns only the display name, note and ways to give; unknown, turned-off and non-Flare+ pages all answer `closed`. It accepts a submission, limited to 5 per submitter per hour and 50 per page per day. The anon role has no grants on the tables, functions or bucket.
5. In-app notification `gift_received` to the owner and active co-parents, with the giver's name. Push copy is generic and names nobody. No push is sent yet. It doesn't count toward the daily reminder cap.

**Access.** Caregivers can't see gifts (same as Finance today). Reads and deletes don't check Flare+, so a family whose Flare+ lapses keeps viewing, downloading and deleting what they received; writes and the public page need Flare+.

**Deletion and export.** Rows cascade from `children` and `auth.users`, so child deletion, account deletion and the inactive purge remove them without changing `_purge_user_data`. `gift-videos/{uid}/` is added to `storagePurge.ts`, so account deletion and the inactive purge remove the videos. Export My Data does not include gifts yet (follow-up 2).

**Disclosures.** Not changed in this PR, because nothing collects this data until the app screens (PR 2) and the public page (PR 3) ship. **PR 2 must update** Privacy § 2 (giver data: name, optional email, message, video, amount), § 5 (the gift page is shared by the parent's choice; anyone with the link sees the display name, note and payment handles), and § 8 (deletion covers gifts and videos), plus Terms (content from givers, acceptable use, givers must be adults) and the FAQ. `/subprocessors` is unchanged: Supabase only.

**Tested.** Local Postgres 16 with a stub of the live schema (`supabase/tests/gifts_rls/`): the migration applies, re-applies as a no-op, and its end-of-file assertions pass. 53 role-by-role checks pass, covering owner, co-parent, caregiver, other family, free owner, anon, service_role, Flare+ lapse, the storage policies, the cron, deleting a page that has gifts, backdating a manual gift, and child-delete cascade. An independent QA pass found the page-delete bug (fixed) and the follow-ups below. Vitest: `src/test/giftPage.server.test.ts` (validation, closed-page uniformity, rate limits, signed upload, finalize checks, CORS); `storagePurge`, `pushNotify` and `notificationCap` updated.

**Code refs:** `supabase/migrations/20261209200000_baby_future_fund_gifts.sql`, `supabase/functions/gift-page/index.ts`, `supabase/functions/_shared/giftPage.ts`, `supabase/functions/_shared/storagePurge.ts`, `supabase/functions/_shared/pushNotify.ts`, `supabase/functions/_shared/notificationCap.ts`, `supabase/functions/check-notifications/index.ts`, `supabase/config.toml`, `supabase/tests/gifts_rls/`. PR #338, merged as `e9bed73` (2026-12-09).

**Follow-ups:**
1. After merge: on live, confirm the bucket is private at 100 MB, the 6 table policies and 2 storage policies exist, anon has no privilege on either table or the RPCs, the cron job exists, and `gift-page` answers `{ closed: true }` for a random token. P0 at merge.
2. Add `gifts` and `gift_pages` to Export My Data (`src/lib/exportUserData.ts`) in PR 2. P1.
3. A giver who starts a video and never finishes leaves the gift with `video_status = 'pending'`. The app should show "video didn't finish uploading" after 3 hours. PR 2. P2.
4. Check the project's global Storage upload limit in the dashboard. If it's below 100 MB, uploads over that limit fail with 413 even though the bucket allows 100 MB. Raise the global limit or lower the bucket's before PR 3. Consider resumable (TUS) uploads for phone videos in PR 3. P1.
5. Confirm on live which client-IP header the edge gateway sets (`cf-connecting-ip` is preferred, then the first `X-Forwarded-For` hop). Send a request with a forged `X-Forwarded-For` and check the hash doesn't change. If it does, the 5-per-hour limit for one giver can be bypassed; the 50-per-page-per-day cap still holds. P1.
6. Gate for PR 2: deleting a child or a single gift from the app must remove its videos through the Storage API (spec SC-006). SQL can't delete Storage objects. Account deletion and the inactive purge already cover `{uid}/`. P0 for PR 2.
7. Sweep abandoned uploads: gifts still `pending` after 3 hours, and their objects, cleaned up through the Storage API from an existing cron function. P2.
---

## 2026-12-10 — Baby Future Fund, PR 2: app screens, export, deletion, disclosures

**Reviewer:** in-house (Claude `legal` pre-review, not legal advice; founder sign-off at merge). **Risk level:** Low–Medium. Low for what ships switched on (a parent-entered gift log). Medium for the gift page, which is built but hidden behind `GIFT_PAGES_LIVE = false` until PR 3 ships the public `/gift/:token` page. The disclosures below are written to be accurate now and once PR 3 turns the page on ("If you set up a gift page…"). No migration, no new edge function, no new subprocessor.

**What changed.**
1. **Rename.** "Finance" is now "Baby Future Fund" in the UI (route stays `/dashboard/financial`), including the notification-settings category label.
2. **Gift log** (`GiftSection`, `GiftLog`, `GiftDetailSheet`, `AddGiftDialog`, `GiftVideoPlayer`, `MoveGiftMoneyCard`; hooks `useGifts`, `useGiftPage`). Parents and co-parents can add a gift by hand (giver name, optional amount, occasion, note), mark Received / Thanked / Moved, watch a gift video (hidden until tapped; a 5-minute signed URL is fetched on tap), save the video to the phone (iOS share sheet / web download), and delete a gift (video removed through the Storage API first, then the row). A video still `pending` after 3 hours shows "didn't finish uploading" (`STALE_PENDING_MS`).
3. **Gift page setup** (`GiftPageSheet`): display name (defaults to the child's first name, editable, with "Anyone with the link sees this. A first name or nickname is enough."), note, ways to give (529 gift code + plan name, Venmo, PayPal.me, "ask me"), a warning that Venmo / PayPal names are visible to anyone with the link, share, copy, turn off, get a new link. **Hidden** while `GIFT_PAGES_LIVE = false`.
4. **Flare+ lapse.** Gifts stay readable, downloadable and deletable; adding or changing gifts and the public page need Flare+ (the page answers `closed`).

**Access.** Owner and active co-parents only. Caregivers and viewers don't see Baby Future Fund (unchanged from Finance). Givers never see the family's records or other gifts.

**Deletion and export.**
- Single gift: video removed through the Storage API, then the row (`useGifts.remove`). If the Storage call fails, the row stays and the parent sees an error, so a row is never deleted with its video orphaned.
- Child: `useChildren.deleteChild` now removes `gift-videos/{owner}/{child}/` through the Storage API before deleting the child; rows cascade. If video removal fails, the child is not deleted (`DELETE_CHILD_FAILED_MESSAGE`). Covered by `useChildren.deleteChild.test.tsx`.
- Account deletion and the 24-month inactive purge already remove `gift-videos/{uid}/` (`storagePurge.ts`, PR 1) and cascade the rows.
- Export My Data now includes `giftPages` (without the link `token`) and `gifts` (without `submitter_hash`) (`src/lib/exportUserData.ts`, test updated). Excluding the token is right: it's a bearer credential for the public page, like `invite_code`. Excluding the hash is right: it's a 7-day abuse control, not data about the parent or child.
- The submitter hash (HMAC of IP + page; raw IP never stored) is nulled after 7 days by the PR 1 cron.
- A video a parent saves to their phone is their own copy and isn't removed by deletion in the app; Privacy § 9 now says so.

**Disclosures (exact sections changed).**
- **Privacy** (`src/pages/PrivacyPage.tsx`), "Last reviewed" → December 10, 2026; "Effective" unchanged.
  - § 2: "Finance planning data" → "Baby Future Fund planning data" (and "account finder" renamed). New **Gifts (Baby Future Fund)** bullet: parent-logged gifts; gift-page details the parent enters; from givers via the page: name, optional email, amount, occasion, message, optional video up to 60 seconds; a short-lived rate-limit code from IP + page, erased after 7 days, raw IP never stored; givers must be adults; giver data used only to deliver the gift and message to the family, never for marketing, givers not contacted; Grace Flare never handles the money.
  - § 3: "Finance reminders" → "Baby Future Fund reminders".
  - § 5: co-parent bullet notes gifts are co-parents only. New bullet: people the parent shares the gift-page link with; the page is off until created; anyone with the link sees the display name, note and ways to give (including any Venmo / PayPal.me name) and can leave a gift, but not the child's records or other gifts; turn off or get a new link at any time; closed while Flare+ is off.
  - § 6: "the Finance section" → "the Baby Future Fund section".
  - § 7: gift pages are for adult family and friends; children may not leave a gift.
  - § 8: deletion right now names deleting a single gift and its video (parents and co-parents).
  - § 9: deleting a gift removes its video and record immediately; deleting a child removes its gift page, gifts and videos immediately; account deletion covers gift pages / gifts (7 days) and gift videos (30 days); gifts survive a Flare+ lapse; a giver can ask the family or use the privacy request form to have their message or video removed; a video saved to the phone is the parent's own copy.
- **Terms** (`src/pages/TermsPage.tsx`), "Last reviewed" → December 10, 2026. § 4: "Finance account finder" → "Baby Future Fund account finder"; new **Gifts** paragraph (Grace Flare does not process, hold, transfer or guarantee any payment and isn't a party to any gift; money moves outside the app under the providers' terms; amounts aren't verified; no tax advice). § 7: new **Gift pages and gift content** paragraph (parent controls who gets the link and is responsible for page content; givers must be 18+; no unlawful, harassing, hateful, threatening, sexually explicit or violent content, no infringement, no third-party personal data without permission; giver licence to store and show to the family; parents and co-parents can delete any gift; we may remove content and turn off a page for breach or misuse).
- **FAQ** (`src/pages/FAQPage.tsx`): new "How does gifting work?"; stored-data answer names gifts; "Finance is shared with co-parents only" → "Baby Future Fund, including gifts, is shared with co-parents only"; "The Finance section" → "The Baby Future Fund section"; "Why are there ads in Finance?" → "Why are there ads in Baby Future Fund?".
- **`/subprocessors`** (`src/pages/SubprocessorsPage.tsx`): Supabase's data categories named account, child profile, tracking, chat and technical data only. Gift data, including videos and what non-users enter, would have been missing, so "gift (including gift videos and what givers enter on a gift page)" was added. Minimal edit; same subprocessor, same purpose and location, so the Privacy § 5 30-day subprocessor notice doesn't apply. "Last reviewed" → December 10, 2026.
- **Direct notice** (`src/components/CoppaDirectNotice.tsx`): "What we collect" adds gifts (giver's name and optional email, amount, occasion, message, any video); "Who we share it with" adds that anyone given a gift-page link sees the name, note and ways to give. Enumeration updated for new signers only, per the 2026-07-19, 2026-08-28 and 2026-11-22 precedents.

**Materiality / notice.** In-house view: **non-material** under Privacy § 11 and Terms § 10, so no 30-day advance notice and no renewed VPC; "Effective" dates unchanged. Reasons: (a) the gift log is parent-entered data within an existing section, the same pattern logged as non-material for Activities, Baby Signs and Food avoidances; (b) the gift page is off by default and exists only if the parent creates it and hands out the link, so nothing changes for a parent who doesn't opt in, and creating the page behind the just-in-time line "Anyone with the link sees this" is itself the parent's separate affirmative choice to make that content visible (consistent with Privacy § 7's "separate, opt-in consent" for new recipients); (c) data from givers is about adults, not children, and is used only to deliver the gift to the family; (d) no new processor, no AI egress, no advertising use. The Terms additions apply only to a new opt-in feature and don't change liability, dispute resolution, fees or existing data use. **This conclusion leans on (b).** If counsel reads a publicly reachable page showing a child's first name (or a parent-chosen name that identifies the child) as a new "disclosure" practice under 16 CFR § 312.5(a)(1) that needs fresh notice to already-consented parents, the gift page would be material, and PR 3 would need 30-day notice by email and in-app before `GIFT_PAGES_LIVE` flips, plus re-acknowledgement of the direct notice. Counsel question 1 below.

**COPPA analysis.**
- **Collection from the parent** (gift log, page details): within the email-plus VPC already given for finance data; non-material under § 312.5(a)(1); direct notice enumeration updated for new signers (§ 312.4(c)).
- **Public page** (PR 3): shows only the display name, note and ways to give. A first name alone isn't "personal information" under 16 CFR § 312.2 (which names "first and last name"), but a note or nickname could add identifying detail. Mitigations: parent-chosen content, the "first name or nickname is enough" hint, an unguessable 256-bit token, turn off / rotate, `closed` responses identical for unknown, off and lapsed pages, no indexing of child records. Recommend PR 3 add `noindex` to the public page.
- **Collection from givers**: givers must be adults; not a child-directed collection, so COPPA doesn't attach to giver data as such. A giver's message or video may mention or show the child; that content is delivered only to the owner and co-parents, isn't sent to any third party, and is deletable by them at any time (§ 312.6 review / delete, § 312.10 retention follow the child record). The 7-day rate-limit hash is minimised (§ 312.7 spirit) and never exposed or exported.
- **Third-party disclosure**: no new third party. Givers' payment-provider names (Venmo / PayPal) are shown, never contacted or sent data by us.
- **Not COPPA but noted:** an optional giver email from a non-user is collected for the family's thank-you only. CCPA/state-law rights for givers are handled through the privacy request form (Privacy § 9), as a manual process.

| # | Item | Risk | Resolution |
|---|---|---|---|
| R1 | Privacy § 2 / § 5 / § 9 didn't cover gift data, the public page or gift deletion | Medium (FTC § 5 completeness) | Redlined, same PR |
| R2 | Terms had no giver-content rules, age line or payment disclaimer | Medium | Redlined, same PR |
| R3 | `/subprocessors` Supabase categories didn't name gift data | Low | Minimal redline; no subprocessor notice |
| R4 | Direct notice didn't name gifts or the page audience | Low | Enumeration added for new signers; no re-notice (Materiality) |
| R5 | Export omitted gifts (backend follow-up 2) | Medium (§ 312.6 / Art. 20) | Fixed: `giftPages`, `gifts`; token and hash excluded |
| R6 | Child / gift deletion left videos in Storage (backend follow-up 6) | High (deletion promise) | Fixed: Storage API first, then rows; child delete aborts if videos can't be removed |
| R7 | Giver bound to Terms without an assent moment | Medium (browsewrap) | PR 3 follow-up below |

**Code refs:** `src/components/financial/GiftSection.tsx`, `GiftLog.tsx`, `GiftDetailSheet.tsx`, `AddGiftDialog.tsx`, `GiftVideoPlayer.tsx`, `GiftPageSheet.tsx`, `MoveGiftMoneyCard.tsx`; `src/hooks/useGifts.ts`, `src/hooks/useGiftPage.ts`, `src/hooks/useChildren.tsx`; `src/lib/gifts.ts` (`GIFT_PAGES_LIVE`, `STALE_PENDING_MS`), `src/lib/giftVideos.ts`, `src/lib/giftShare.ts`, `src/lib/giftWays.ts`, `src/lib/exportUserData.ts`; tests `src/hooks/__tests__/useChildren.deleteChild.test.tsx`, `src/lib/__tests__/exportUserData.test.ts`; disclosures `src/pages/PrivacyPage.tsx`, `src/pages/TermsPage.tsx`, `src/pages/FAQPage.tsx`, `src/pages/SubprocessorsPage.tsx`, `src/components/CoppaDirectNotice.tsx`. PR #340, merged as `f1c73cb` (2026-12-10).

**Follow-ups:**
1. Backend follow-up 1 (live checks after the PR 1 merge) stands if not already logged as done. P0.
2. ~~Backend follow-up 2: add `gifts` and `gift_pages` to Export My Data.~~ ✅ **DONE in this PR.**
3. ~~Backend follow-up 3: "video didn't finish uploading" after 3 hours.~~ ✅ **DONE in this PR** (`STALE_PENDING_MS`, `GiftDetailSheet`).
4. Backend follow-up 4 (global Storage upload limit vs the 100 MB bucket; consider resumable uploads). **Carried to PR 3.** P1.
5. Backend follow-up 5 (confirm the client-IP header on live; forged `X-Forwarded-For` must not change the hash). **Carried to PR 3.** P1.
6. ~~Backend follow-up 6: deleting a child or a single gift removes its videos through the Storage API.~~ ✅ **DONE in this PR.**
7. Backend follow-up 7 (sweep abandoned `pending` uploads and their objects from an existing cron). **Carried to PR 3.** Until then, an abandoned object under a child's folder is still removed by child deletion (folder listing) and account deletion, but not by single-gift deletion if `video_path` was never set. P2.
8. PR 3 must flip `GIFT_PAGES_LIVE` and re-check § 5 against the live page.
9. PR 3: the public page must carry a clear assent line next to the submit button: "You must be 18 or older. By sending, you agree to our Terms and Privacy Policy," with links, so the Terms § 7 giver obligations bind (clickwrap, not browsewrap). Add a required 18+ checkbox or equivalent. P1 for PR 3.
10. PR 3: enforce the 60-second video limit that Privacy § 2 states (client and, where practical, server); add `noindex` to `/gift/:token`. P1.
11. PR 3: re-run this materiality call against the live page (counsel question 1). If counsel says material, send the 30-day notice before the flag flips.
12. Ops: write a short runbook for a giver's removal request (Privacy § 9): find the gift by page and giver name, remove the video through the Storage API, then the row, and tell the family. P2.
13. Counsel questions: (1) Is a parent-created, link-only public page showing a parent-chosen display name (default: child's first name) a material change in "disclosure" practices under 16 CFR § 312.5(a)(1) for already-consented parents? (2) Is a submit-button assent line enough to bind non-user givers to Terms § 7, and is the giver licence in § 7 sufficient for storing their video? (3) Any money-transmitter or state gift-solicitation exposure from showing 529 / Venmo / PayPal handles, given Grace Flare never touches funds?

## 2026-12-10 — Baby Future Fund, PR 3: public gift page goes live

**Reviewer:** in-house (Claude pre-review, not legal advice; founder sign-off at merge). **Risk level:** Medium. This turns on the opt-in public page. No migration, no edge-function change, no new subprocessor, no change to Privacy or Terms text.

**What changed.**
1. **`/gift/:token`** (`src/pages/GiftPage.tsx`, `src/lib/giftPageApi.ts`), logged out. It shows the display name, the parent's note and the ways to give, plus a form: giver name (required), email (optional, "Only the parents see this. We never email you."), amount (optional), occasion, message (≤1,000 characters), and an optional video. Unknown, off and lapsed pages show the same "This gift page isn't open". Errors are plain: rate limited, closed, network, server. If the video doesn't make it, the note is kept and the giver is told. If the upload itself failed they can retry; if the upload landed but confirming it failed, the retry only confirms. If the server couldn't take the video, or the page closed meanwhile, they're told to send it to the parents another way.
2. **Giver assent (follow-up 9, R7).** There is a required checkbox right above the submit button: "I'm 18 or older. By sending, I agree to the Terms and Privacy Policy." with links. Nothing is sent until it's ticked (clickwrap).
3. **60-second video (follow-up 10).** `VideoRecorder` stops recording at 60 seconds. A chosen file is refused if it's over 60 seconds, over 100 MB, or not MP4/MOV/WebM, or if the browser can't read its length within 5 seconds. "Choose a video" opens the photo library, not the phone's camera app, which has no 60-second stop. The camera app is used only on browsers that can't record in the page, and the file is checked the same way afterwards. Send is held while the camera is open or recording. The server checks only type and size, so the 60-second promise rests on the client. A modified client could send a longer video up to 100 MB. That's acceptable for now: the parent can delete any gift, and the giver is the only party who'd bypass it.
4. **No indexing, no leaks.** `vercel.json` sends `X-Robots-Tag: noindex, nofollow`, `Referrer-Policy: no-referrer` and `Cache-Control: no-store` on `/gift/*`, and the page adds the matching meta tags. Venmo and PayPal links use `rel="noopener noreferrer"`, so the token never travels in a Referer header. There are no analytics, tracking or sponsor scripts in the app or on this route. The app-wide Google Fonts stylesheet (`index.html`) does load here, so Google sees the visit, but `no-referrer` keeps the link token from being sent. Self-hosting the fonts would remove that request (follow-up 5).
5. **Display name starts blank (FR-024).** `GiftPageSheet` no longer pre-fills the child's first name. The parent types what relatives see, under the hint "Anyone with the link sees this. A first name or nickname is enough."
6. **`GIFT_PAGES_LIVE` flipped to true** (follow-up 8). Parents with Flare+ can now create, share, turn off and rotate a gift page.
7. **Hardening.** `isOccasion` now checks own keys only, so `?for=constructor` can't pass.

**§ 5 re-check against the live page (follow-up 8).** Privacy § 5 says anyone with the link sees the display name, note and ways to give (including any Venmo or PayPal.me name), can leave a gift, and can't see the child's records or other gifts. The live page matches: the public response holds only those three fields, and gifts are write-only from the page. Privacy § 2 (giver fields, a video up to 60 seconds, the 7-day IP-derived code, adults only, no marketing, Grace Flare never handles money) matches the form and its copy. Terms § 4 (no payment processing) is restated on the page as "Grace Flare never handles the money".

**Materiality (follow-up 11).** The PR 2 entry called the gift page non-material because of (b): the page exists only if the parent creates it and hands out the link. It flagged one risk, that the display name defaulted to the child's first name. That default is gone. The name is blank and typed by the parent at setup, next to the line saying anyone with the link sees it. In-house view: **non-material**, so no 30-day notice and no re-acknowledgement. Counsel question 1 from the PR 2 entry still stands as a confirmation, not a blocker.

| # | Item | Risk | Resolution |
|---|---|---|---|
| R1 | Givers bound to Terms without assent (PR 2 R7) | Medium | Fixed: required 18+ and Terms checkbox before send |
| R2 | 60-second promise not enforced | Medium | Fixed on the client; server checks size only (noted above) |
| R3 | Page could be indexed, or the token leaked through Referer | Medium | `noindex` header and meta tag, `no-referrer`, `noreferrer` links |
| R4 | Display name defaulted to the child's first name | Medium (COPPA disclosure) | Fixed: blank by default (FR-024) |
| R5 | No process for a giver's removal request (PR 2 follow-up 12) | Low | `docs/runbook-gift-removal.md` |

**Code refs:** `src/pages/GiftPage.tsx`, `src/components/gift/VideoRecorder.tsx`, `src/lib/giftVideoFile.ts`, `src/lib/giftPageApi.ts`, `src/lib/gifts.ts` (`GIFT_PAGES_LIVE`, `isOccasion`), `src/components/financial/GiftPageSheet.tsx`, `src/App.tsx`, `vercel.json`; tests `src/pages/__tests__/GiftPage.test.tsx`, `src/lib/__tests__/giftPageApi.test.ts`, `src/lib/__tests__/giftVideoFile.test.ts`; runbook `docs/runbook-gift-removal.md`. PR #342, merged as `c46a666` (2026-12-10).

**Follow-ups:**
1. Founder, before or right after merge: (a) Check the global Storage upload limit in the Supabase dashboard is at least 100 MB (PR 2 follow-up 4). (b) Confirm the client-IP header on live with one real submission (PR 2 follow-up 5). P1.
2. Sweep abandoned `pending` uploads (PR 2 follow-up 7). Still open. P2.
3. Optional: a server-side duration check (for example, reading MP4 or WebM headers in `finalize`) if abuse appears. P3.
4. Counsel questions 1–3 from the PR 2 entry stand.
5. Self-host the Nunito and Quicksand fonts so no third party is contacted from `/gift/*`. P3.
6. Idempotent submit: if a submit reaches the server but the reply is lost, sending again creates a second gift. Add a client-generated key that the server dedupes on. P3; the parent can delete a duplicate.

## 2026-12-10 — Baby Future Fund, PR 4: invites made and sent on the parent's phone

**Reviewer:** in-house (Claude pre-review, not legal advice; founder sign-off at merge). **Risk level:** Low. No migration, no edge-function change, no new subprocessor, no new data collected or stored, no Privacy or Terms text change.

**What changed.** A "Send an invite" button on the gift-page card (shown only when the page is on and Flare+ is active) opens `InviteComposer`. The parent picks an occasion and edits a starting message. They can add an event name and date, a photo, and one of three card designs (or no card). The app draws the card on the phone and opens the share sheet with the card, the message and the gift link tagged `?for=<occasion>`. On the web it uses Web Share. If files can't be attached, it copies the text and downloads the card. If the share sheet fails, the parent is pointed to Copy message or Email (mailto).

**Data.**
- **Nothing is sent to or stored by Grace Flare** (FR-020, FR-022). The message, event name, date and photo live only in the open sheet. The composer is mounted only while it's open, so all of it is dropped when it closes, and the photo's pixels are released. Nothing is written to the database, Storage, local storage or analytics.
- **The photo** is decoded on the device, kept only as a copy at most 1,000 px on its longest side, and drawn into a JPEG card, so its EXIF data (location, camera, time) is not carried into the card. On iOS the card is written to the app's cache for the share sheet and deleted right after (`giftInviteShare.ts`, `finally`). On the web it is downloaded only in the copy fallback, to the parent's own downloads.
- **Clipboard**: when a card is shared from the iOS app, the message and link are also put on the parent's own clipboard, because some apps (WhatsApp, Instagram) keep only the image. The parent is told. This stays on their phone.
- **Recipients**: Grace Flare never sees who the invite goes to. The parent sends it from their own Mail, Messages or other app. No contact access is requested.
- **The card** shows the page's display name (which the parent chose and which anyone with the link already sees), the event name and date if entered, the photo if chosen, "Give to [name]'s future" and "Made with Grace Flare". It does not show the link token (FR-023); the link travels in the message.
- **The `?for=` tag** only pre-selects the occasion on the public page (PR 3; fixed list; unknown values ignored). It isn't stored beyond the giver's own choice of occasion, which was already disclosed.

**COPPA.** A parent can put their child's photo and the event details on a card, but the card is created on and sent from the parent's device to people the parent chooses. Grace Flare doesn't collect, store, or disclose it, so it isn't a collection or disclosure by the operator under 16 CFR § 312.2. The photo never reaches our servers. Copy in the composer says so: "Your photo stays on this phone. It's never uploaded."

**Disclosures.** None needed: no new category, purpose or recipient. Privacy § 2 (gift page details the parent enters) and § 5 (people the parent shares the link with) already cover the link being shared. Optional later: a FAQ line "Can I send an invite?" (not required).

| # | Item | Risk | Resolution |
|---|---|---|---|
| R1 | Child's photo on an invite card | Low | Made and kept on the device; EXIF dropped by re-encode; cache file deleted after sharing |
| R2 | Relatives' contacts | None | Never accessed or stored; the parent's own apps send it |
| R3 | Link token on the card image | Low | Not printed on the card; travels only in the message text |

**Code refs:** `src/components/financial/InviteComposer.tsx`, `src/components/financial/GiftSection.tsx` (entry point and gating), `src/lib/giftInvites.ts`, `src/lib/giftInviteCard.ts`, `src/lib/giftInviteShare.ts`, `src/index.css` (`--invite-*` tokens); tests `src/lib/__tests__/giftInvites.test.ts`, `src/lib/__tests__/giftInviteShare.test.ts`, `src/components/__tests__/InviteComposer.test.tsx`, `src/components/__tests__/GiftSection.test.tsx`. PR #TBD.

**Follow-ups:** none required. Optional: an FAQ entry for invites. P3.

## 2026-12-10 — Profile & Settings reorganized into collapsible sections; Delete Account moved inside "Privacy & account"

**Reviewer:** in-house (Claude pre-review, not legal advice; founder approved the layout in session). **Risk level:** Low. No Privacy, Terms or FAQ text change, no migration, no new data, no change to what deletion or export does.

**What changed.** `src/pages/dashboard/ProfilePage.tsx` now groups settings into six sections that start collapsed: Family & sharing, Notifications, Preferences, Reports & exports, AI & Claude, Privacy & account. **Export My Data**, the FAQ / Privacy Policy / Terms links, and the **Delete Account** button (Danger Zone) now sit inside "Privacy & account". Before, they were always visible at the bottom of the page.

**Deletion and access rights (Privacy § 7–8, COPPA § 312.6).** Both remain self-serve. Each is one tap further away (open the section), on the same screen. The section summary reads "Export, privacy, delete account", so the controls are named before the section is opened. The Delete Account confirmation dialog and the `delete-account` edge-function path are unchanged. Delete Account keeps its destructive styling, and its touch target was raised to 48px. This is the same pattern iOS Settings uses, and it doesn't make deletion harder in a way that would be a dark pattern.

**AI-processing disclosure.** The paragraph "Grace Flare uses AI to generate… processed by our AI provider" moved into "Privacy & account", next to the Privacy Policy link. It is collapsed by default. The disclosure of record is still Privacy § 4 and `/subprocessors`; the Profile paragraph is a convenience summary.

**Copy that names the location.** These "Profile → X" / "Settings → X" paths still work. Each control is on the same Profile screen inside a section whose label or summary names it. The wording was left unchanged, so `COPPA_DIRECT_NOTICE_VERSION` doesn't need a bump and Privacy's "Last reviewed" date stays the same:
- `PrivacyPage.tsx` (Profile → Export My Data, Profile → Delete Account, Profile → What Grace Flare remembers, Settings → Connect to Claude)
- `FAQPage.tsx` (Profile → Delete Account)
- `CoppaDirectNotice.tsx` (the versioned COPPA direct notice)
- `McpConsentPage.tsx:268` (Settings → Connect to Claude)

A later copy pass may add the section name, e.g. "Profile → Privacy & account → Delete Account". That would need a direct-notice version bump.

| # | Item | Risk | Resolution |
|---|---|---|---|
| R1 | Delete Account behind one collapsed section | Low | Section label names it; same screen; one extra tap; confirmation unchanged |
| R2 | Export My Data behind one collapsed section | Low | Same as R1 |
| R3 | "Profile → X" paths in Privacy, FAQ, direct notice, MCP consent | Low | Still accurate (same screen, labelled section); wording accepted as-is |
| R4 | AI-processing summary paragraph now collapsed | Low | Moved next to the Privacy Policy link; Privacy § 4 and `/subprocessors` are the disclosures of record |

**Code refs:** `src/pages/dashboard/ProfilePage.tsx`; chevron-class fix in `src/components/ExportHistory.tsx` and `src/components/ConnectClaudeSettings.tsx`. PR #TBD.

**Follow-ups:** none required.
---

## 2026-12-10 — Baby Future Fund, PR 6 backend: Cash App and Zelle, saved account details, events

**Reviewer:** in-house (founder approved the 2026-12-10 redesign decisions in spec 003 and the spec 001 amendment; Claude). **Risk level:** Medium (new stored data, two new handles shown on a public link), mitigated below. **Merging applies `20261210120000_future_fund_redesign.sql` to production and redeploys `gift-page`. It needs founder approval first.**

**What this adds (backend; the screens come in the PR 6 frontend half and PR 7).**
1. Ways to give: **Cash App** ($cashtag, stored without the "$") and **Zelle** (an email or a 10-digit U.S. phone). Zelle has no link, so the public page shows the email or phone itself. Both carry the same "Anyone with the link will see it" warning as Venmo and PayPal (`showsPublicHandle`).
2. `child_account_status`: each account is "To look into" (no row), Opened or "Not for us" (`status = 'skipped'`). Opened accounts can store a plan name, a 529 gift code and a contribution link (https only). These are what the parent chooses to share with family; no account numbers or balances.
3. `child_finance_finder`: two tap-only answers, `control_ok` (comfortable with the child controlling the money at 18–21) and `citizen_ssn` (is the child a U.S. citizen with an SSN: yes / no / not sure). **No SSN is collected or stored**, only the yes/no/not-sure answer. Still no income, tax or state questions.
4. `public.gift_events`: occasion, name, optional date, optional goal, "Show progress to family" (off by default), optional linked account, auto-close date (the app sets 30 days after the event) and a closed time. No photos or invite text (spec decision 4). Gifts can carry the event (`gifts.event_id`, same child only, enforced by a composite foreign key).
5. `gift-page` function: an event link `?e=<id>` shows the event's name, occasion, date and whether it's open. Amounts appear only when the parent turned on "Show progress", and then only the goal and the total of gifts the parent marked Received. Unknown ids and another child's events answer `event: null`, so a link can't be used to probe ids. A gift sent from an event link is tagged with the event only while it's open.

**Access.** `gift_events` follows `gifts`: owner and in-entitlement co-parents read and delete; writes need Flare+; caregivers, viewers and anon get nothing. The account-status UPDATE policy (owner and co-parent) is unchanged and now covers the new columns.

**Deletion and export.** `gift_events` cascades from `children` and `auth.users`, so child deletion, account deletion and the inactive purge remove it with no change to `_purge_user_data`. Deleting an event keeps its gifts (the link goes to null). New columns ride on their tables' existing cascades. Export My Data adds `giftEvents` and the new columns on `gifts`, `accountStatus` and `financeFinder`.

**Disclosures.** Not changed here. **PR 7 must update** Privacy § 2 (event details, saved account details, the two new finder answers), § 5 (Cash App tag or Zelle email/phone, and event name and date, are visible to anyone with the link; goal and progress only when the parent turns it on), and the FAQ. `/subprocessors` is unchanged: Grace Flare doesn't call Cash App or Zelle; the page only shows the handle.

**Tested.** Local Postgres 16 (`supabase/tests/gifts_rls/run.sh`): both gifts migrations apply twice; 53 existing checks and 76 new checks pass (way rules, account status by owner / co-parent / caregiver / other family, finder answers, event RLS by role and Flare+ lapse, cross-child event links rejected, event delete with client claims keeps gifts, child and account delete cascades). Vitest: `src/test/giftPage.server.test.ts`, `src/lib/__tests__/giftPageApi.test.ts`, `src/lib/__tests__/gifts.test.ts`, `src/lib/__tests__/exportUserData.test.ts`.

**Code refs:** `supabase/migrations/20261210120000_future_fund_redesign.sql`, `supabase/functions/_shared/giftPage.ts`, `supabase/functions/gift-page/index.ts`, `src/lib/giftWays.ts`, `src/lib/giftPageApi.ts`, `src/lib/exportUserData.ts`, `src/hooks/useGifts.ts`, `src/integrations/supabase/types.ts`, `supabase/tests/gifts_rls/`. PR #TBD.

**Follow-ups:**
1. After merge: on live, confirm the new columns, the 4 `gift_events` policies, `gifts_event_same_child_fkey` (SET NULL on `event_id` only), and that anon has no privilege on `gift_events`. P0 at merge.
2. PR 7: Privacy § 2 / § 5 and FAQ copy above, before the events UI ships. P0 for PR 7.
3. Test every Cash App link format (`https://cash.app/$<tag>/<n>`) on a real iPhone, in-app browsers included, before the public page offers it (spec decision 1). P1.

---

## 2026-12-10 — Baby Future Fund, PR 6 frontend: four-question account finder, one ranked list, Cash App and Zelle on the gift page

**Reviewer:** in-house (Claude pre-review, not legal advice; founder approved the spec 001 amendment in session). **Risk level:** Low.

**What changed.**
- The account finder asks four tap-only questions instead of two. The two new ones are whether the parent is comfortable with the
  child controlling the money at 18 to 21, and whether the child is a U.S. citizen with a Social Security number. The control answer is
  stored (`child_finance_finder.control_ok`). The citizenship answer is **kept only in the parent's device storage and never sent to
  Grace Flare** (QA 2026-12-10: citizenship status is CPRA sensitive personal information; storing it would be a material change to
  children's data under Privacy § 12). The `citizen_ssn` column was removed from the migration before it was applied. The number is
  never asked for.
- Terms (Account finder paragraph), FAQ ("Is this financial advice?") and Privacy (sponsored-content paragraph) said "two questions" /
  "two answers". All three now say four, and Terms names them.
- Privacy § 2 "Baby Future Fund planning data" now lists every new stored item: the control answer, "not for us", and the optional
  plan name, gift code and contribution link, and says the citizenship answer stays on the device.
- Cash App and Zelle are added wherever ways to give are listed: Privacy § 2 (twice), Privacy § 5, Terms § 4 Gifts, FAQ (twice).
- **Materiality call:** non-material. Reasoning: the new stored fields are parent-entered planning preferences and account labels of
  the same kind already disclosed (finder answers, opened accounts, 529 gift code on the gift page), used for the same purpose, seen
  by the same people (the parent and co-parents), with no new recipient, processor or sharing. The only sensitive item (citizenship)
  is not collected. Zelle email or phone is shown only when the parent opts in, under the same public-handle warning the founder
  accepted for Venmo and PayPal (spec 003, 2026-12-09 #4). Founder approved merging this PR in session on 2026-12-10.
  "Last reviewed" already reads December 10, 2026.
- Accounts can be marked "Not for us"; that also stops the reminder for that account (a row exists).
- The public gift page shows Cash App (link with the amount filled in) and Zelle (email or phone with a copy button). Setup warns that
  anyone with the link sees them, the same as Venmo and PayPal (spec 003 decision 2026-12-09 #4).

| # | Item | Risk | Resolution |
|---|---|---|---|
| R1 | Citizenship / SSN question: sensitive PI under CPRA | Low | Answer stays on the device; column removed before apply; copy says so |
| R1a | Privacy § 2 didn't list the new stored finder/account fields | Low | Updated in this PR (QA 2026-12-10 blocker) |
| R1b | Cash App and Zelle missing from Privacy, Terms and FAQ lists | Low | Updated in this PR (QA 2026-12-10 blocker) |
| R1c | Older installed iOS builds read any account row as Opened, so a "Not for us" account shows as Opened there | Low | Accepted: display-only, no data loss; fixed by updating the app |
| R2 | Terms / FAQ / Privacy described the finder as two questions | Low | Updated in this PR |
| R3 | Zelle shows a parent's email or phone to anyone with the link | Low | Parent opts in; same warning as other handles; can turn the way off or rotate the link |
| R4 | Sponsored links vs. the now-ranked account list (Privacy says sponsors "never appear in your account-finder results") | Low | **Resolved (founder, 2026-12-10):** sponsored links show only on the neutral, unranked list before the finder is answered; once answered, no card carries a sponsor. Privacy § sponsored-content text stays accurate unchanged. Test: `FinancialTab.test.tsx` "sponsored links" |

**Code refs:** `src/lib/accountFinder.ts`, `src/components/financial/AccountFinder.tsx`, `src/components/records/FinancialTab.tsx`,
`src/components/financial/AccountCard.tsx`, `src/pages/GiftPage.tsx`, `src/lib/giftPayLinks.ts`, `src/pages/TermsPage.tsx`,
`src/pages/FAQPage.tsx`, `src/pages/PrivacyPage.tsx`.

---

## 2026-12-10 — Baby Future Fund, PR 7: events and the Fund home

**Reviewer:** in-house (Claude pre-review, not legal advice; founder approved the spec 003 redesign decisions #4–#6 and asked for
PR 7 in session). **Risk level:** Low.

**What changed.** Parents can create events (occasion, name, optional date, optional goal, optional linked account; stored in
`gift_events`, schema live since PR 6 #347). Each event is shared as the child's existing gift link plus `?e=<event id>`; there is
still one link per child. Gifts left through an event link carry `gifts.event_id`. Events close on their own 30 days after their
date. The Baby Future Fund home is reorganized (fund total, events, to do, all gifts, accounts). Invite text and photos are still never
stored (FR-022 still holds for them).

**Disclosures updated in this PR.**
- Privacy § 2 (Gifts): lists the stored event fields and that event-link gifts are linked to the event.
- Privacy § 5 (gift page link holders): event name and date are visible to link holders; goal and received total only when the
  parent turns on "Show progress to family" (off by default). Changed "other gifts" to "anyone's individual gifts", since an
  opted-in progress total is an aggregate.
- FAQ (gifting answer): the same, in plain words.

**Materiality call:** non-material. Parent-entered labels for gifts already disclosed, same purpose, same viewers (parent, co-parents,
and link holders the parent chose). The only new thing a link holder can see beyond the event name is an aggregate total that the
parent must turn on per event. No new processor, no new recipient, no child data on the public page.

| # | Item | Risk | Resolution |
|---|---|---|---|
| E1 | Event name could include personal details (e.g. a last name) shown on the public page | Low | Parent-written, same as the page's display name and note; parent can edit or delete the event |
| E2 | Progress total reveals how much family gave in aggregate | Low | Off by default; per-event opt-in; shows only gifts the parent marked received |
| E3 | Foreign or guessed event ids | Low | Edge function returns `event: null` for unknown or other-child ids, and submit drops them (PR 6 tests) |

**Code refs:** `src/pages/PrivacyPage.tsx`, `src/pages/FAQPage.tsx`; feature code in `src/components/financial/*`,
`src/hooks/useGiftEvents.ts`, `src/lib/giftEvents.ts`, `src/pages/GiftPage.tsx`.

---

## 2026-12-10 — Connect to Claude becomes "AI Assistant" (Claude, ChatGPT, Grok)

**Reviewer:** in-house (Claude pre-review via the `legal` agent, not legal advice; founder approved scope in session: own page,
three assistants, Flare+ gate unchanged). **Risk level:** Medium. **Status:** L1–L4 decided and implemented in PR #349; MCP security
hardening (separate audit, same PR) also lands before the first parent connects.

**What changed.** The MCP card moved out of Profile into its own page, Profile → AI Assistant (`/dashboard/ai-assistant`, also
in More). The page gives setup steps for Claude, ChatGPT, and Grok, each ending in an optional "turn off model training" step.
Server unchanged: same read-only tools, same consent screen, same Flare+ gate. Registration was never Claude-only (open dynamic
client registration plus PKCE). **Not yet proven:** `mcp_clients` on live has 0 rows, so no assistant, Claude included, has
completed a connection against production. ChatGPT and Grok need a real end-to-end test before parents are pointed at them.

**Disclosures updated.**
- Privacy § 4: names Claude, ChatGPT, and Grok "or another assistant that supports this kind of connection" (open registration
  means the list can't be closed). Says the parent's own agreement and settings with that provider decide retention **and
  model training**, and recommends checking the training setting. Says these providers aren't subprocessors, and that a
  co-parent or caregiver with access can also connect their own assistant (true of the current code; see L1). Dropped the old
  sentence that our Anthropic DPA "covers that transmission": the parent's own Claude pulls the data under the parent's terms,
  so Anthropic isn't processing it for us, and the sentence wasn't accurate even for Claude.
- Privacy § 5: same recipient wording; each person revokes their own connections.
- `/subprocessors`: all MCP wording removed from the Anthropic row. "Not used to train models" is now scoped to "data Grace
  Flare sends to Anthropic". New section, "Assistants you connect yourself (not subprocessors)", outside the list.
- FAQ: new entry on connecting an assistant (includes the training-setting line). The "third parties" answer now mentions it.
- Consent screen: neutral recipient wording plus a bold training-setting line; fixed a missing space after "your own AI assistant".
- Page footnote: answers can be wrong, aren't medical advice; training-setting line.

**Materiality call: non-material (founder, 2026-12-10).** See L3.

| # | Item | Risk | Resolution |
|---|---|---|---|
| L1 | Co-parents and caregivers can grant their own assistant access to the owner's child; the owner can't see or revoke it | High | **Founder decision 2026-12-10: owner and co-parents only.** Caregivers are blocked at approve and on every tool call (server). Privacy § 4/§ 5, FAQ and direct notice say so |
| L2 | Consent screen doesn't name who's asking; open registration allows a phishing client | High | **Founder approved 2026-12-10.** Consent screen shows the registered name and the verified redirect host, with a warning for unrecognised hosts |
| L3 | Material-change notice (Privacy § 13) | High | **Founder decision 2026-12-10: non-material.** Grace Flare's own collection, use and disclosure practices are unchanged; the server was never assistant-restricted; no data moves without a new per-connection approval on the consent screen, which now names the recipient and the training risk; 0 existing grants, so no prior consent is widened |
| L4 | COPPA direct notice (`CoppaDirectNotice.tsx`) doesn't mention the assistant path | Medium | **Done.** One sentence added; `COPPA_DIRECT_NOTICE_VERSION` bumped to 2026-12-10. Acknowledgement is once-only, so existing signers aren't re-prompted; new signatures record the new version |
| L5 | Consumer AI may train on child data | Medium | Disclosed in Privacy, FAQ, consent, footnote; training-off step in every guide |
| L6 | Spoofable `client_name` in the connected list | Low | Shown raw, never upgraded to a brand; host-based name is a follow-up with L2 |
| L7 | Vendor menu names change | Low | Steps name the place and action; re-check quarterly |
| Q | For outside counsel when commissioned: is a parent-directed release to a training-capable consumer AI a § 312.2 "disclosure" (email-plus would then be unavailable)? | — | Logged |

**Code refs:** `src/pages/PrivacyPage.tsx`, `src/pages/SubprocessorsPage.tsx`, `src/pages/FAQPage.tsx`,
`src/pages/McpConsentPage.tsx`, `src/components/AiAssistantSettings.tsx`, `src/lib/aiAssistantGuides.ts`,
`src/pages/dashboard/AiAssistantPage.tsx`, `supabase/functions/mcp/index.ts` (gate message only).

## 2026-12-10 — MCP server hardening: co-parent-only enforced on the server, consent screen names the requester

**Reviewer:** in-house (backend agent; founder-approved scope, PR #349). **Risk level:** Medium (closes L1 and L2 of the entry
above on the server). **Status:** code + migration `20261210140000_mcp_hardening.sql` in PR #349; applies on merge. Live had 0
rows in `mcp_clients` / `mcp_access_tokens` / `mcp_authorization_grants`, so no existing connection is affected.

**What changed.**
- **Who can connect (L1).** `/oauth/approve` now refuses anyone who doesn't own a child and isn't an active, seat-entitled
  co-parent of one (`mcp_can_connect()`), with "Only a parent or co-parent can connect an AI assistant." Every tool call is
  gated by `mcp_can_read_child()`, and `list_accessible_children` lists only those children. A caregiver-only, viewer-only,
  archived or foreign child id gets the same "Child not found" result. In-app access for caregivers is unchanged (no RLS
  policy or in-app helper touched). This makes the server match what Privacy § 4 and the FAQ already say.
- **Consent screen names the requester (L2).** The page fetches the registered `client_name` from `GET /oauth/client` (only
  for a registered client + redirect pair, so a hand-made consent link can't borrow a trusted name) and shows "**{name}** at
  **{host}** wants to read {child}'s logs." The host is parsed from the same redirect URI that `/oauth/approve` re-validates,
  so it is where the code goes. Hosts other than Claude, ChatGPT/OpenAI, Grok/xAI (and subdomains) or localhost show "We
  don't recognise this app. Only approve if you started this connection yourself." Registration is not host-restricted.
- **Data minimisation.** Six RPCs that returned whole rows (including `parent_id` and bookkeeping columns) now return explicit
  user-facing columns only. Tool errors no longer carry database messages.
- **Token lifetime.** A connection can be refreshed for at most 90 days, then the parent re-approves. Reusing an old refresh
  token, or replaying a used authorization code, revokes the connection.

**Disclosures:** none needed. Privacy § 4 / § 5, FAQ and the direct notice already say caregivers can't connect; consent copy
adds the requester line and the warning only. **Follow-ups:** consent-screen child list still comes from `useChildren`, which
also includes children the user only has caregiver access to (display only; the server gate is authoritative). No rate
limiting on `/oauth/register` or `/oauth/token` yet.

**Code refs:** `supabase/functions/mcp/index.ts`, `supabase/functions/_shared/childDataTools.ts`,
`supabase/functions/_shared/mcpOAuth.ts`, `src/pages/McpConsentPage.tsx`, `src/lib/mcpKnownHosts.ts`,
`supabase/migrations/20261210140000_mcp_hardening.sql`.

## 2026-12-11 — Sign in with Google and Apple: COPPA email-plus step 1 from a provider-verified email; Privacy / Terms disclosures

**Reviewer:** in-house (Claude pre-review via the `legal` agent, not legal advice; founder decisions 2026-12-10 in `tasks/todo-social-auth.md`). **Risk level:** Medium. **Status:** redlines applied in this PR. The feature ships **dark** behind `VITE_SOCIAL_AUTH_ENABLED`; the buttons stay hidden until provider setup and the Apple relay test (S5) are done. **Merging applies migration `20261211000000_social_auth_vpc_and_consent.sql` to production; the founder approved the merge on 2026-12-11.**

**What changed.** "Continue with Apple" and "Continue with Google" on the signup and login screens (web and iOS). The Terms/Privacy checkbox gates the buttons on signup. A first-time account created from login sees the same checkbox inline before continuing. `record_signup_consent` stamps `data_consent_*` with server `now()`, only if NULL, and accepts only the current version ('1.0'). Supabase links a Google/Apple identity automatically to an existing account with the same verified email; per Supabase docs ("Identity Linking > Automatic linking"), unconfirmed identities on the existing user are removed on link, which closes pre-account takeover (S8). Google/Apple return name, email, the email-verified flag, provider ID (and a Google picture URL) to Supabase Auth. No child records are sent to them, except that, for Apple "Hide My Email" users, our emails pass through Apple's relay.

**COPPA email-plus step 1 (founder decision 2026-12-10).** For Google/Apple sign-ups, the provider's verified-email assertion counts as step 1 in place of our signup-confirmation link. Steps 2 (typed-name signed direct notice) and 3 (separately-actionable email #2) are unchanged. This is defensible because email #2, sent after consent and needing its own click, is the load-bearing proof of inbox control. The conditions, all implemented:
- Supabase Auth inserts social users unconfirmed and then confirms them with an UPDATE, so `sync_email_confirmation_to_vpc` stamps step 1 at confirmation. `handle_new_user` covers an insert that arrives already confirmed, using the same rules.
- The provider is read from `raw_app_meta_data`, which clients can't set.
- Google **and** Apple get `google_oidc` / `apple_oidc` only with `email_verified = 'true'` and a non-blank email.
- An unverified social email later confirmed by a link we mailed (`confirmation_sent_at` set) gets `email_link`. One auto-confirmed with neither gets **no** step-1 credit, so the account fails closed.
- Email signups are unchanged (`email_link`).
- The new `profiles.vpc_first_confirmation_source` column records `email_link` / `google_oidc` / `apple_oidc`; existing rows are backfilled to `email_link`; the column is server-only.
- `send-vpc-email` refuses (409 `consent_required`) for social accounts with no consent stamp.
- Email #2 now carries the revocation notice.

**Materiality call: non-material (founder, 2026-12-11).** Social sign-in is an optional sign-in method. There is no change to the collection, use or disclosure of children's data, and no subprocessor is added. The Effective date is unchanged; Last reviewed moves to 2026-12-11. No renewed VPC, and no direct-notice or data-consent version bump.

| # | Item | Risk | Resolution |
|---|---|---|---|
| S1 | Privacy § 7 says every parent confirms a link we send at signup; social sign-ups don't | Blocker | Fixed: step (i) names the Google/Apple alternative; step (iii) names the relay address; the record keeps the step-1 method |
| S2 | Google/Apple identity data not in Privacy § 2 | High | Fixed: § 2 redline |
| S3 | § 5 "share only with" omits Google/Apple and the Apple relay path | High | Fixed: § 5 bullet with links to Google's and Apple's privacy policies; they are not subprocessors |
| S3a | Google display name becomes `profiles.full_name` and is shown to invited family; Apple usually supplies none | Medium | § 2 names the source and who sees it; no backfill from the COPPA typed signature |
| S4 | Step-1 audit record had no provenance | High | Fixed: `vpc_first_confirmation_source` |
| S5 | Mail to `@privaterelay.appleid.com` is dropped unless senders are registered with Apple | High | **Open (founder):** register the Resend domain and the `privacy@` / `coppa@` mailboxes in Apple Private Email Relay; live-test with a relay account **before turning on the flag** |
| S6 | Social sign-in bypasses the EEA/UK geo-block | High | Fixed: buttons hidden on login and signup while blocked or still checking; the inline consent card shows the region copy; Privacy § 2 / § 12 updated |
| S7 | Account exists before Terms consent (login path) | Medium | Partly fixed: inline consent card, plus a server refusal of email #2, so no child data without consent. **Open:** dashboard-level gate; purge of unconsented accounts after a short window |
| S8 | Auto-link onto an unconfirmed email/password account | High | Fixed by Supabase behaviour (docs quoted in the migration) |
| S9 | Email #2 lacked the email-plus revocation notice | Medium | Fixed: `send-vpc-email` text and HTML |
| S10 | Terms § 1 assent described only "Create account" | Medium | Fixed: Terms § 1 and § 5 |
| S11 | Apple token revocation on account deletion (App Store 5.1.1(v)) | Medium | **Open:** `delete-account` / `inactive-account-purge` should call Apple's revoke endpoint before the flag is on for iOS |
| S12 | Email-plus cited as § 312.5(b)(2)(ii) | Medium | **Open:** verify against eCFR and fix the cite in Privacy § 7, CLAUDE.md and code comments |
| S13 | App Store privacy label / Google Sign-In SDK privacy manifest | Medium | **Open:** re-check before submitting the iOS build |
| Q | For outside counsel when commissioned: does a third-party IdP's verified-email assertion satisfy email-plus's first contact, given the unchanged post-consent confirmatory email? | — | Logged |

**Disclosures updated.** Privacy § 2, § 5, § 7 and § 12 footnote; Terms § 1 and § 5; `/subprocessors` gains a "Sign-in providers you choose (not subprocessors)" section. The direct notice is unchanged.

**Code refs:** `supabase/migrations/20261211000000_social_auth_vpc_and_consent.sql`, `supabase/functions/send-vpc-email/index.ts`, `supabase/functions/_shared/emailTemplates.ts`, `src/pages/Auth.tsx`, `src/lib/socialAuth.ts`, `src/components/SocialSignInButtons.tsx`, `src/lib/vpcGate.ts`, `src/pages/PrivacyPage.tsx`, `src/pages/TermsPage.tsx`, `src/pages/SubprocessorsPage.tsx`.

## 2026-12-11 — S7 follow-up: route-level Terms consent gate for Google/Apple accounts

**What changed.** Before this, the Terms/Privacy consent card for a Google/Apple account with no `profiles.data_consent_given_at` only existed on `/auth`. A parent who closed the app at the card and reopened on `/dashboard` got in without agreeing. A gate now wraps every route (`SignupConsentGate` around `<Routes>` in `App.tsx`):

- **Google/Apple sessions only.** The gate reads the parent's own `profiles.data_consent_given_at` (RLS: own row). If it is NULL, the gate stores the intended path in `post_login_redirect` and sends the parent to `/auth`. The existing inline card collects consent there, then returns the parent to that path.
- **Email/password sessions:** no query and no behaviour change. They consent in the signup form, and `handle_new_user` records it.
- **Exempt routes** a parent must reach without consent: `/auth`, `/reset-password`, `/privacy`, `/terms`, `/faq`, `/subprocessors`, `/rights-request`, `/vpc-confirm`, `/invite/:code`, `/gift/:token`. Gated: `/`, `/dashboard/**`, `/upgrade`, `/settings/connect-claude/consent` (the AI Assistant data-sharing consent), and unknown paths.
- **Failed read = not agreed**, the same as `Auth.tsx`. The card asks again; for an account that already agreed, `record_signup_consent` is a no-op.
- **Offline.** After the server confirms consent, either by a profile read or by a successful `record_signup_consent`, the device stores `consent_ok:<uid>` in localStorage. Later launches, offline ones included, pass without a read. Consent can't be withdrawn short of account deletion, and deletion retires the uid, so the flag never goes stale. Residual gap: a Google/Apple account that agreed before this change, has never opened the app online since, and launches offline sees the card until it reconnects. Social sign-in still ships dark (`VITE_SOCIAL_AUTH_ENABLED`), so no such account is expected.

**S7 status.** The dashboard-level gate is done. **Still open:** purging unconsented accounts after a short window (backend).

**Materiality call: non-material.** This enforces an agreement the Terms already require. There is no change to the collection, use or disclosure of data, and no Privacy/Terms text changes.

**Code refs:** `src/components/SignupConsentGate.tsx`, `src/lib/signupConsent.ts`, `src/pages/Auth.tsx`, `src/App.tsx`, `src/components/__tests__/SignupConsentGate.test.tsx`, `src/pages/__tests__/Auth.socialSignIn.test.tsx`.

## 2026-12-11 — S12 follow-up: email-plus citation corrected to 16 CFR § 312.5(b)(2)(viii)

**Reviewer:** in-house (Claude, using the `researcher` agent). **Risk level:** Medium → resolved. **Change:** non-material (citation only; no change to the consent method).

The Privacy Policy § 7, CLAUDE.md and `send-vpc-email` comments cited email-plus as § 312.5(b)(2)(ii), which is the credit/debit-card method. The FTC's 2025 COPPA amendments (90 FR, Apr. 22, 2025, FR Doc. 2025-05904; compliance date Apr. 22, 2026) added knowledge-based authentication and facial-match-to-ID as listed methods, which moved email-plus from the 2013 proviso at (b)(2)(vi) to **(b)(2)(viii)**. They also added a parallel "text plus" method at (b)(2)(ix). The conditions are unchanged:
- The operator must not "disclose" children's personal information (§ 312.2).
- One additional step is required. Ours is the confirmatory email #2 sent after consent; the typed-name signature is extra assurance, not the regulatory "plus".
- The operator must give notice that consent can be revoked. Since 2026-12-11 this is in email #2 (S9).

**Verification limit:** eCFR, govinfo and Cornell LII were blocked from the research session. The numbering comes from consistent search excerpts of those pages and the Federal Register final rule, plus law-firm summaries. **Open:** the founder should open https://www.ecfr.gov/current/title-16/chapter-I/subchapter-C/part-312/section-312.5 once and confirm (b)(2)(viii).

**Not changed, on purpose:** earlier log entries and the comments in already-applied migrations (`20260508010000`, `20261206000000`) keep the old cite as historical records.

**Code refs:** `src/pages/PrivacyPage.tsx` § 7, `supabase/functions/send-vpc-email/index.ts`, CLAUDE.md (VPC flow paragraph).

---

## 2026-12-12 — Baby Future Fund polish: gift page copy, picking an existing video, invite text, delete-account copy

**Reviewer:** in-house (Claude pre-review, plus a `legal` agent read of the whole uncommitted diff on 2026-12-12: no P0, no copy changed, findings below; not legal advice; founder sign-off at merge). **Risk level:** Low. Copy and presentation only. No migration, no edge-function change, no new field, no new subprocessor, no change to Privacy, Terms or FAQ text. The "I sent it" label, the order of steps on the gift page and the consent checkbox wording are unchanged.

**What changed.**
1. **Public gift page copy (`/gift/:token`).** The header now explains the page: "{name}'s family set up this page for gifts toward {name}'s future. You give straight to them with the options below. Grace Flare never handles the money." The smaller copy of that money line under the pay buttons is dropped from the form view and kept on the thank-you screen, so the page still states it once in each view. Under "Send it": "After you send, come back to this page to add your name and a note." The browser tab reads "A gift for {name}" while a page is open and "Gift page" otherwise; {name} is the display name already shown on the page. The amount field has a visible "Amount" label and a fixed "$". When the link is for an open event, the occasion chips are hidden and the event's occasion is saved with the gift, even if the link also carries an occasion picked in the invite (`?for=`). An ended event keeps the chips, so the giver can still see and change the occasion.
2. **Money copy.** Both starting invite messages and the plain Share message add, in the parent's voice: "The link opens {name}'s gift page on Grace Flare. Gifts go straight to us, never through the app." The parent can edit the message before sending. On the Fund home, the total card reads "$X ready to move to an account" (was "not moved to an account yet"), and a hand-added gift not yet received reads "Expected" (was "Not received yet"). The gift sheet adds, for a page gift awaiting the parent: "Tick Received once you see the money." A page gift stays To confirm until the parent ticks Received, as spec 003 decision 2026-12-10 #2 says; ticking Thanked does not change that. Ticking Moved now also ticks Received; clearing Received clears Moved.
3. **Giver video: an existing video is allowed everywhere.** On browsers that can't record in the page, the file picker no longer forces the camera, so the phone offers camera or library. This supersedes the last sentence of item 3 in the PR 3 entry (2026-12-10), which said the camera app is used on those browsers. The checks are the same as before: 60 seconds, 100 MB, MP4/MOV/WebM, and a file whose length can't be read is refused ("We couldn't check how long that video is. Try a different video, or an MP4."). Browsers that can record already offered "Choose a video" from the library. The helper line is now "Up to 60 seconds, so keep it short. Only the parents can watch it."
4. **Delete-account copy (Profile → Privacy & account).** Danger Zone: "Permanently delete your account and everything saved for the children you added, including Baby Future Fund gifts and videos. This can't be undone." Confirm dialog: "This permanently deletes your account and everything in it. For each child you added, that covers their profile, logs, milestones, and their Baby Future Fund gift page, gifts, messages and videos. Any saved chat history goes too. Save any gift videos to your phone first. This can't be undone." The control did not move and `handleDeleteAccount` is unchanged.
5. **Entry-point copy.** Onboarding's Baby Future Fund preview reads "Answer four quick questions and see which accounts to look into for your baby, and how to open them." (was "two quick questions … accounts to open"). The Records tile hint says "Baby Future Fund". A free co-parent with nothing saved sees "Gifts for {name} are part of Flare+. They turn on when the parent who added {name} has Flare+." with no upgrade link.

**Claims checked against the code and the disclosures.**
- *"Grace Flare never handles the money" / "never through the app".* Terms § 4 (Gifts): Grace Flare "does not process, hold, transfer, or guarantee any payment"; money moves "only between the giver and you, outside the app". Privacy § 2 (Gifts) ends with the same sentence as the page. FAQ: "The money never goes through Grace Flare; it goes straight from them to you or your child's account." The new lines say the same thing and add no promise. Nothing here says a gift arrived: a giver's "I sent it" still shows as To confirm until the parent ticks Received, and only Received gifts count in totals.
- *"Tick Received once you see the money."* Matches Terms § 4: "Confirm with your plan or provider that a gift arrived."
- *"ready to move to an account" and "Expected".* Relabels of figures that already existed; no new computed dollar figure, no account, plan or firm named, no prompt to add money.
- *Existing video.* Privacy § 2 says givers may leave "an optional video of up to 60 seconds" and does not say how it is made, so it covers a chosen video. Terms § 7 (gift pages and gift content) applies to any video.
- *"Only the parents can watch it."* Unchanged claim. Privacy § 5 and the FAQ limit gifts to the parent and co-parents.
- *Occasion from the event link.* Privacy § 2 lists the occasion among what a giver enters and says event-link gifts are linked to the event. On an open event's link the occasion always comes from the event the parent created, and the pay note uses the same value; the stored field is the same.
- *Delete-account copy.* Checked against the deletion code, not just the policy. `delete-account` purges every `{uid}/` object in `USER_STORAGE_BUCKETS`, which includes `gift-videos` (keys start with the owner's id), then calls `delete_user_account()`, which deletes the caller's saved chat rows and `children` rows. `gift_pages`, `gifts` (the message is a column on the gift) and `gift_events` cascade from `children` and `auth.users`, and their `parent_id` is always the child's owner. So an owner's deletion removes the gift page, gifts, messages and videos; a co-parent's deletion removes none of them. The copy says "for each child you added" for that reason. "Any saved chat history" stays because Privacy § 2 says conversations saved before 2026-08-28 are still stored and are deleted with the account. Privacy § 8 and § 9 and the FAQ deletion answer already say account deletion covers gift pages, gifts and gift videos, with the 7-day and 30-day outer limits; the in-app copy is now as complete as they are.
- *Onboarding.* The finder has four questions and frames results as accounts "to look into", the wording the 2026-09-30 and PR 6 entries require.

**Contradictions found:** none. No copy was changed for this review and no disclosure needed an edit.

**Materiality call:** non-material. No new data category, recipient, purpose, processor or retention period. The delete-account copy describes deletion that already happens and is already in Privacy § 9. The video change widens how a giver can supply a video that Privacy § 2 already covers, under the same limits. No 30-day notice and no re-acknowledgement.

| # | Item | Risk | Resolution |
|---|---|---|---|
| L1 | "set up this page to save for {name}'s future" states the family's purpose; Grace Flare doesn't check how a gift is used | Low | Kept. It speaks for the family, not Grace Flare, and the next sentence says Grace Flare never handles the money; Terms § 4 says Grace Flare is not a party to any gift. Founder may prefer "to give to {name}'s future" |
| L2 | "Gifts go straight to us" in the invite, when a 529 gift code sends money to the plan | Low | Parent's own words, editable before sending; Terms § 4 uses the same "between the giver and you" framing |
| L3 | A video picked from the library can carry details the phone saved in the file, such as when or where it was filmed | Low | Not new: recording browsers already allowed a library video. Stored as sent, seen only by the parent and co-parents. Follow-up 2 |
| L4 | A co-parent reading the delete dialog could think the child's gifts go with their account | Low | Fixed in the copy: "for each child you added" |
| L5 | Tab title puts the display name in the giver's browser history | Low | Same name the page already shows; `noindex`, `no-referrer` and `no-store` on `/gift/*` are unchanged |

**`legal` agent read (2026-12-12).** Scope: the whole uncommitted diff, read against the code and against `PrivacyPage.tsx` (§ 2, § 5, § 8, § 9), `TermsPage.tsx` (§ 4, § 7), `FAQPage.tsx`, `CoppaDirectNotice.tsx` and `SubprocessorsPage.tsx`. P0 here means the copy says something the code or a disclosure contradicts.

*P0: none.* Nothing was applied, so no copy and no test changed. Each claim below was re-checked in the code, not taken from the in-house read:
- "Grace Flare never handles the money", "You give straight to them", "never through the app": the page only shows the parent's handles and opens the provider's own link. Same statement as Terms § 4, Privacy § 2 and the FAQ. The thank-you view still carries the money line.
- Delete-account copy: `gift-videos` is in `USER_STORAGE_BUCKETS`; `_purge_user_data` deletes the caller's chat rows and `children` rows; `gift_pages`, `gifts` and `gift_events` cascade from `children`, and `gifts.parent_id` is bound to the child's owner by the insert policy. "For each child you added" is right for an owner and for a co-parent. "Save any gift videos to your phone first" points at a control that exists (`GiftVideoPlayer`, `saveGiftVideo`) and that works while Flare+ is off.
- Co-parent Flare+ card: `hasPlus` is `useChildOwnerPremium`, so "when the parent who added {name} has Flare+" is how access is decided. No upgrade link, no repeat prompt.
- Onboarding: `AccountFinder` has `QUESTION_COUNT = 4`; "accounts to look into" is the required framing.
- "Expected", "To confirm", "Tick Received once you see the money": no label says money arrived on the giver's word. Moved now also sets Received; that is the parent's own tick.
- Video picker: the type, 100 MB and 60-second checks run on every chosen file, and a file whose length can't be read is refused. The 18+ and Terms checkbox is unchanged.

| # | Finding | Rank | Resolution |
|---|---|---|---|
| A1 | Gift page header, "set up this page to save for {name}'s future". This is Grace Flare's own sentence on a public page, the parent can't edit it, and it tells a giver what the family does with the money. Grace Flare doesn't check that, and with Venmo, PayPal, Cash App or Zelle the money lands in a personal account. A purpose statement to the person paying is the kind of claim FTC Act § 5 looks at. It does not contradict Terms § 4 and the invite card already says "Give to {name}'s future", so it is not a P0 | P1 | Kept as written. Redline for the founder: "{name}'s family set up this page for gifts toward {name}'s future." Add to the open gift-page questions for counsel (PR 2 entry, follow-up 13). Sharpens L1 **Applied before commit:** the header now reads "{name}'s family set up this page for gifts toward {name}'s future." |
| A2 | A video chosen from the library is stored as sent, and the parent can save that same file. It can carry when and where it was filmed. Privacy § 2 lists what a giver gives us and doesn't mention this; under CPRA, precise location is sensitive personal information. The library was already open on recording browsers; this change opens it on every browser | P2 (was P3) | No copy change. Either strip those details on upload, or add to Privacy § 2: "A video is stored as the giver sends it, including any details their phone saved in the file, such as when and where it was filmed." Follow-up 2 |
| A3 | "Only the parents can watch it." Access is the owner and in-entitlement co-parents (`can_manage_child_finance`), and Terms § 7 lets Grace Flare remove gift content. The claim is unchanged from PR 3 and matches Privacy § 5 in substance | P2 | Kept. Optional redline: "Only {name}'s parents and co-parents can watch it." |
| A4 | "$X ready to move to an account" could be read as a balance Grace Flare holds. The figure is gifts the parent marked Received and not Moved, and it sits under "Confirmed gifts" | P2 | Kept. Optional redline: "$X received, not in an account yet" |
| A5 | "Gifts go straight to us" when the only way to give is a 529 gift code | P2 | Kept, same reasoning as L2 |
| A6 | Not from this diff. If the Storage purge fails for a bucket, `delete-account` logs it and still deletes the rows and the user. No job in `supabase/functions` sweeps what is left, so Privacy § 9's 30 days for files then depends on someone doing it by hand. The dialog now names videos, which makes this path matter more | P1 | No copy change; the copy is right when the purge works. Follow-up 5 |

*Top questions for outside counsel:* (1) A1, whether Grace Flare may state the family's purpose on the public page in its own voice. (2) A2, whether Privacy § 2 must mention details saved inside a giver's video. (3) The open gift-page questions from the PR 2 entry, follow-up 13, still stand.

This is a pre-review by an AI assistant, not legal advice. A licensed attorney must review and sign off before public launch.

**Code refs:** `src/pages/GiftPage.tsx`, `src/components/gift/VideoRecorder.tsx`, `src/lib/giftVideoFile.ts`, `src/lib/giftInvites.ts`, `src/lib/giftShare.ts`, `src/lib/gifts.ts`, `src/components/financial/GiftSection.tsx`, `src/components/financial/GiftLog.tsx`, `src/components/financial/GiftDetailSheet.tsx`, `src/pages/dashboard/ProfilePage.tsx`, `src/components/OnboardingWizard.tsx`, `src/lib/homeSections.ts`; deletion path read from `supabase/functions/delete-account/index.ts`, `supabase/functions/_shared/storagePurge.ts`, `supabase/migrations/20260509000000_fix_purge_helper_remove_supplement_logs_and_storage.sql`, `supabase/migrations/20261209200000_baby_future_fund_gifts.sql`, `supabase/migrations/20261210120000_future_fund_redesign.sql` (none edited); tests `src/pages/dashboard/__tests__/ProfilePage.flarePlus.test.tsx`, `src/pages/__tests__/GiftPage.test.tsx`, `src/lib/__tests__/giftInvites.test.ts`, `src/lib/__tests__/giftVideoFile.test.ts`. Branch `claude/baby-future-fund-polish`; commit hash to be added at merge.

**Follow-ups:**
1. Run the `legal` agent over this diff before commit and apply any P0s. **Closed 2026-12-12:** the agent read is recorded above; it found no P0 and no longer gates the commit. What is left is the founder's call on A1 (keep the header line or take the redline). P1, not blocking.
2. Ask counsel, with the open gift-page questions from the PR 2 entry, whether Privacy § 2 should say that a giver's video is stored as sent, including any details saved in the file, or strip those details on upload instead (A2). P2, raised from P3 because every browser now offers the library.
3. Founder decision needed: a note that came with no money stays in To confirm, and the only ways to clear it are ticking Received or deleting it. Letting Thanked clear it would amend spec 003 decision 2026-12-10 #2, so it was left out of this batch. P3.
4. Not checked on a phone: the camera-or-library picker on a browser that can't record in the page. P2.
5. Backend, own PR: when the Storage purge fails for a bucket during account deletion, files stay under `{uid}/` with no job to remove them (A6). Add a retry or a sweep, or stop before the row delete as single-gift deletion does. Not caused by this change. P1.

## 2026-12-11 — Sign in with Apple: revoke the Apple link when an account is deleted

**Reviewer:** in-house (Claude, `backend` + `legal` pass pending). **Risk level:** Low. **Change:** deletion behavior; no Privacy Policy text edited yet.

App Store Review Guideline 5.1.1(v) and Apple's account-deletion guidance require an app that offers Sign in with Apple to revoke the user's Apple token when the account is deleted. Deleting our rows alone leaves Grace Flare in the person's "Apps Using Apple ID" with an active link, which would make the Privacy Policy's deletion promise untrue for Apple users.

**What changed:** at iOS Apple sign-in the app sends Apple's one-time authorization code to the new `apple-siwa-token` function, which exchanges it at Apple and stores the refresh token in `public.apple_siwa_tokens` (service role only, RLS on, no client policy, cascades with the auth user). `delete-account` and `inactive-account-purge` call Apple's revoke endpoint with that token before deleting the user. A missing token, missing secrets or an Apple error is logged and never blocks the deletion.

**New data held:** an Apple refresh token per Apple user, until the account is deleted. It is a credential for revoking the link, not child data, and Apple is an identity provider, not a subprocessor.

**Open for the legal pass:** (a) whether Privacy § 8 (deletion) should name the Apple link revocation, and § 3 the stored token; (b) Apple users who signed in on the web (OAuth) are not covered, only native iOS.

**Code refs:** `supabase/functions/_shared/appleSiwa.ts`, `supabase/functions/apple-siwa-token/index.ts`, `supabase/functions/delete-account/index.ts`, `supabase/functions/inactive-account-purge/index.ts`, `supabase/migrations/20261211120000_apple_siwa_tokens.sql`, `src/lib/socialAuth.ts`.
