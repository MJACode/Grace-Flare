# FutureFund fold-in

**Date:** 2026-12-09 · **Decision (founder):** FutureFund stops being a separate product. Its gifting and
education-savings ideas move into Grace Flare as **Baby Future Fund** ([spec 003](../specs/003-future-fund/spec.md)).
After this lands, the `MJACode/FutureFund-` and `MJACode/futurefund-landing-page` repos are archived (read-only;
reversible).

FutureFund never had app code. It was a constitution, a roadmap, and one spec set (sign up → child → savings goal →
progress). This file keeps what's still useful so nothing has to be dug out of an archived repo.

## Where each FutureFund idea went

| FutureFund item | What it was | Where it lands in Grace Flare |
|-----------------|-------------|-------------------------------|
| F-001 / F-002 Parent account, child profile | Sign-up, nickname-only child | **Already exists** (with COPPA consent). Dropped |
| F-003 Savings goal and progress | Target amount and date, manual contributions | **Parked.** Baby Future Fund's gift log + "moved to account" total covers most of it. Revisit if parents ask for a target |
| F-004 "Am I on track?" projection | Monthly amount needed, no promised returns | **Parked**, alongside F-003 |
| F-005 Export and delete | Required by the FutureFund constitution | **Already exists** in Grace Flare. Spec 003 extends delete to gifts and videos |
| F-006 Reminders and milestones | Monthly nudge, 25/50/75% emails | **Dropped.** Conflicts with Grace Flare Constitution I (no nagging). Only the one-time "move gift money" card survives |
| F-007 Family pledges via private link | Grandparents see a goal and pledge | **Spec 003, Phase 1** (gift page + message or video) |
| F-008 Linked account balance (Plaid) | Read-only 529 balance, first paid feature | **Spec 003, Phase 3** candidate. Possible Flare+ feature |
| F-009 Open a 529 via partner | Partner-held, KYC | Today: account finder + sponsor links. Partner opening is a later idea |
| F-010 Automatic contributions | Recurring deposits | **Parked** (money movement) |
| F-011 Premium waitlist | Test willingness to pay | **Not needed.** Flare+ already exists, and Baby Future Fund gifting is a Flare+ feature (founder, 2026-12-09) |

## Business model ideas carried over

From FutureFund's approved model (2026-10-02), adapted:

- **Gifting fee.** A small, optional, giver-paid fee on card gifts. It's Baby Future Fund Phase 2 only, shown before
  payment and never pre-checked. Check App Store rule 3.2.1(vii) (100% of a person-to-person gift must reach the
  receiver) with counsel; giving happens on the web page, which is likely outside that rule.
- **Partner revenue.** A referral fee when a parent opens a 529 or custodial account through a partner. Grace Flare
  already runs labeled sponsor links on account cards, so the finance-ads counsel brief applies.
- **B2B2C.** Employers or credit unions offer Grace Flare + Baby Future Fund as a benefit. Explore once retention data
  exists.
- **Ruled out:** advertising on the public gift page, selling data, tracking pixels, holding funds.

## Rules carried over

FutureFund's **Money Movement Policy** carries into spec 003 as the Money principle: Grace Flare never holds
funds, and any money movement needs a regulated partner, a dedicated plan with a threat model, a security review
with no open high-severity findings, and the founder's written approval. Recommend adding it to the Grace Flare
constitution as a MINOR amendment (v1.1.0) when Phase 2 starts.

## Stage gates, adapted

| Gate | Evidence | Unlocks |
|------|----------|---------|
| **Phase 1 → Phase 2** | Spec 003 SC-003: 100 families with at least one gift; at least 25% of givers chose a method that sends money to the parent | Phase 2 plan, partner selection, counsel review |
| **Phase 2 → Phase 3** | Card giving live with low dispute rate; partner can deposit to a 529 or Trump Account | Direct-to-account gifts, linked balances |

## Start now, outside the build (carried from FutureFund)

- Book a fintech-lawyer call: person-to-person gift payments via a platform partner, giver fees, and 529 referral
  fees (broker-dealer questions).
- Compare Stripe Connect and alternatives for parent payouts (identity checks, fees, payout speed, App Store fit).

## Archive checklist (after spec 003 merges)

- [ ] Archive `MJACode/FutureFund-` on GitHub.
- [ ] Archive `MJACode/futurefund-landing-page` on GitHub.
- [ ] Founder: take down any live FutureFund domain, Vercel deploy, or Lovable project (not reachable from Claude
      Code).
