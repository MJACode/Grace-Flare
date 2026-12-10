# Feature Specification: Flare+ Free Week (opt-in, no card)

**Feature Branch**: `claude/affectionate-tesla-k9t0kl` (spec only; build is held until paid Flare+ launches)

**Created**: 2026-12-10

**Status**: Draft. Founder decisions recorded 2026-12-10; Apple App Store check still open

**Input**: Founder direction (2026-12-10): stop blurring Flare+ features for free parents ("bad UI experience")
and instead show what they're missing. Then: "Maybe we can give new users who are free a free week of the Flare+
experience … Maybe they can opt into it." Decisions taken the same day: **no card**, **offer it on day 3–5**,
**spec it for launch**, and **one free week per family, which only the primary parent can start**. Teasers on
gated features take a free parent to the Flare+ page, which lists everything Flare+ includes.

## Context

Today every account has Flare+ free under early access: new signups get it automatically, with no end date. So
there are almost no free parents yet, and this feature only matters once paid Flare+ launches (early access ends).
This spec is the plan for that launch.

## Why (Constitution III: Subtract Before You Add)

**Parent problem:** A free parent can't judge whether Flare+ is worth paying for. A blurred card shows them a
smudge, not their own baby's next nap. Parents pay for something they have watched work for their own child.

**What this replaces or simplifies:**
- **Replaces the blurred previews** as the main way a free parent first experiences Flare+. They use the real
  thing for a week instead of looking at a blur.
- **Replaces the card-required, auto-renewing 7-day trial** in the paywall that's built but switched off. There
  is one trial in the product, not two.
- It adds one opt-in moment, one reminder and one end-of-week screen. It adds no new feature, only time-limited
  access to features that already exist.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Opt in to a free week at the right moment (Priority: P1)

A free parent who has been logging for a few days sees a single, calm offer: "You've logged 3 days. Want to see
what Flare+ predicts for your baby? Free for a week. No card." They tap to start, and Flare+ turns on
immediately. Or they dismiss it and carry on, with nothing lost.

**Why this priority**: This is the whole feature. Without the offer and the switch-on there is no trial.

**Independent Test**: Create a free account, log on 3 separate days, and confirm the offer appears once. Accept
it and confirm every Flare+ feature works straight away with no payment step.

**Acceptance Scenarios**:

1. **Given** a free primary parent who has logged on 3 different days and is at least 3 days past signup,
   **When** they open the app, **Then** they see the free-week offer once.
2. **Given** the offer is showing, **When** the parent taps "Start my free week", **Then** Flare+ is on for 7
   days, no payment details are asked for, and the app confirms the end date in plain words ("Flare+ is on until
   Tue, Dec 17").
3. **Given** the offer is showing, **When** the parent dismisses it, **Then** it doesn't pop up again on its
   own. They can still start the week later from the Flare+ page or the Flare+ row in Profile.
4. **Given** a parent who has never logged on 3 days, **When** they open the Flare+ page, **Then** they can
   still start their free week from there. The day 3–5 offer is the prompt, not the only door.

---

### User Story 2 - Know where you stand during the week (Priority: P2)

During the week the parent can always see how long Flare+ has left. On day 5 they get one gentle heads-up:
"2 days left of Flare+."

**Why this priority**: A trial that ends without warning feels like a trick. The brand is "warm, never preachy",
and a no-card trial only builds trust if its end is predictable.

**Independent Test**: Start a trial, move the clock to day 5, and confirm exactly one reminder is sent and the
days left show in Profile.

**Acceptance Scenarios**:

1. **Given** an active free week, **When** the parent opens the Flare+ row in Profile, **Then** it shows the days
   left and the end date.
2. **Given** day 5 of the week, **When** reminders run, **Then** the parent receives one reminder (in-app, and
   push if they've allowed notifications). It's worded as information, not pressure.
3. **Given** the parent has turned off notifications, **When** day 5 arrives, **Then** only the in-app notice
   shows.

---

### User Story 3 - End of week recap and a clear choice (Priority: P2)

When the week ends, Flare+ switches off on its own. Next time they open the app, the parent sees a short recap of
what they used, for example "12 nap predictions, 1 meal plan, 3 activities", with two equal choices: keep Flare+
(go to the paywall) or carry on free.

**Why this priority**: This is the point where the trial turns into a paying parent. It's also where we prove
there was no catch.

**Independent Test**: Start a trial, move the clock past 7 days, and confirm Flare+ is off, the recap shows once,
and "Carry on free" leaves the parent on a working free app.

**Acceptance Scenarios**:

1. **Given** a free week that started 7 days ago, **When** the end time passes, **Then** Flare+ is off and the
   parent is never charged.
2. **Given** the week has ended, **When** the parent next opens the app, **Then** they see the recap once, with
   "Keep Flare+" and "Carry on free" shown with equal weight.
3. **Given** the parent used no Flare+ features during the week, **When** the recap shows, **Then** it lists what
   Flare+ includes instead of showing zeros.
4. **Given** the week has ended, **When** the parent opens a Flare+ feature, **Then** they see the standard
   Flare+ teaser, not a blur. The offer to start a free week is not shown again.

---

### Edge Cases

- **Things made during the week** (meal plans, sign plans, activity plans, visit-prep questions, Speech Class
  progress): these stay viewable after the week ends. Making new ones needs Flare+. Nothing a parent created is
  deleted (Constitution IV).
- **Partners invited above the free limit during the week**: they keep their access after the week ends, and no
  new partners can be added above the free limit. (Default; see Assumptions.)
- **Partners and caregivers**: only the primary parent (the person who owns the children) can start the
  family's free week. Partners and caregivers never see the offer and can't start it. During the week, partners get
  exactly what they would get if the primary parent were paying for Flare+. Today that means nap and feed
  predictions, which already follow the family's plan. A partner who is also the primary parent of a different
  family can start that family's week.
- **Already paying, or had early access**: neither is offered a free week. Early-access accounts already had
  Flare+ for months.
- **Trial running when the parent buys Flare+**: the paid plan starts immediately. The trial ends, and they keep
  Flare+ without interruption.
- **Account deleted during the week**: same as any deletion. Nothing extra to clean up, no payment to cancel.
- **Clock changes and time zones**: the week is exactly 7 × 24 hours from the moment of opt-in, regardless of
  time zone, and the end date shown uses the parent's local time.
- **Offer timing**: the offer can appear from day 3. If a parent reaches 3 logging days later than day 5, they
  still get the offer then. Late loggers don't lose it.
- **Child added late**: logging days count across all of the account's children.

## Requirements *(mandatory)*

### Functional Requirements

**Eligibility and offer**

- **FR-001**: Only the primary parent of a family (the person who owns the children, not a partner or caregiver)
  MUST be able to see the offer or start the free week. They are eligible only if they are on the free tier, their
  family has never had a free week, they have never paid for Flare+, and they did not have early-access Flare+.
- **FR-002**: The app MUST show the free-week offer automatically once, when an eligible parent has logged on at
  least 3 different calendar days and is at least 3 days past signup.
- **FR-003**: The offer MUST be dismissible with one tap and MUST NOT reappear on its own after being dismissed.
- **FR-004**: An eligible parent MUST be able to start the free week at any time from the Flare+ page and from
  the Flare+ row in Profile, whether or not they saw the automatic offer.
- **FR-005**: Starting the free week MUST NOT ask for any payment details or app store purchase.

**During the week**

- **FR-006**: For 7 days from opt-in, the parent MUST have the same access as a paying Flare+ parent, including
  features that call AI.
- **FR-007**: The app MUST show the days left and the end date in the Flare+ row in Profile for the whole week.
- **FR-008**: The app MUST send exactly one reminder on day 5, in-app, plus a push notification if the parent has
  allowed them. The copy is information only ("2 days left of Flare+"), with no countdown pressure, guilt or
  urgency language (Constitution I).

**End of week**

- **FR-009**: Flare+ MUST switch off automatically 7 days after opt-in, with no charge and no action needed from
  the parent.
- **FR-010**: The first time the parent opens the app after the week ends, the app MUST show a one-time recap of
  the Flare+ features they used, with "Keep Flare+" and "Carry on free" given equal weight.
- **FR-011**: Content created during the week MUST stay viewable after it ends.
- **FR-012**: Each family MUST get at most one free week, ever. Partners in the family can't start a second one.
  During the week, partners get what they would get if the primary parent paid for Flare+.
- **FR-013**: Access to Flare+ during the week MUST be granted and ended by the server, so that switching devices,
  reinstalling or changing the phone's clock cannot extend it (Constitution VII).

**Replacing what's there**

- **FR-014**: The card-required, auto-renewing 7-day trial in the dormant paywall MUST be removed, along with its
  "Try free for 7 days" wording, so the product has one trial.
- **FR-015**: Flare+ features MUST NOT be shown blurred to free parents. They see a teaser card that names the
  feature and takes them to the Flare+ page, which lists everything Flare+ includes and where they can subscribe
  (shipping now, ahead of launch; see Dependencies).

**Legal**

- **FR-016**: Terms MUST describe the free week (no payment needed, no auto-renewal, one per family, started by
  the primary parent), and `docs/legal-review-log.md` MUST get an entry, in the same PR that turns the feature on
  (Constitution II).

### Key Entities

- **Free week**: belongs to one family and is started by its primary parent. Records when it started, when it
  ends, and how it ended (expired, or converted to paid). At most one per family.
- **Offer state**: whether the automatic offer has been shown and whether it was dismissed, so it shows once.
- **Usage summary**: a count of each Flare+ feature used during the week, for the recap. Counts only, no new
  child data.

## Success Criteria *(mandatory)*

### Measurable Outcomes

Targets are proposals for the founder to confirm at launch.

- **SC-001**: At least 30% of parents who see the automatic offer start their free week.
- **SC-002**: At least 60% of parents on a free week use at least one Flare+ feature on 3 or more days of the
  week.
- **SC-003**: At least 10% of parents who finish a free week choose Flare+ within 14 days of it ending.
- **SC-004**: Zero parents are charged for a free week, and zero support requests ask how to cancel one.
- **SC-005**: No parent sees a blurred Flare+ feature anywhere in the app.
- **SC-006**: 100% of free weeks end within 1 hour of the 7-day mark.

## Assumptions

- **Launch-only.** Nothing is built until paid Flare+ launches. Early access stays as it is until then.
- **Partners above the free limit** keep access after a free week ends (Constitution IV: no role loses what it
  had). We accept that this is a small loophole.
- **AI cost.** A trial parent uses the same AI features as a paying one. The cost of one week per account is
  accepted as acquisition cost. Existing per-feature free quotas (for example, one free meal plan per child) are
  unchanged and still apply after the week ends.
- **No new data processors or new child data.** The usage summary counts feature use only. Privacy and
  `/subprocessors` don't change; Terms do (FR-016).
- **Copy** follows the Brand Guidelines voice: direct, warm, no "Don't miss out", no countdown timers.

## Dependencies & Risks

- **Teaser cards instead of blur** (FR-015) and the **Flare+ row in Profile** (FR-004, FR-007) ship now, before
  launch, in the same PR as this spec.
- **Apple App Store rules (open risk, unverified).** We ship on iOS. Apple may treat free access to paid features
  that isn't granted through its in-app purchase system as a problem. This MUST be checked before the plan is
  written. If Apple requires it, the fallback is Apple's own free-trial offer, which needs an Apple ID purchase
  step but no charge. That would change FR-005 and needs a founder decision.
- **Paywall and purchase flow** must exist for "Keep Flare+" to go anywhere. This spec doesn't cover building it.
- **Notifications**: the day-5 reminder reuses the app's existing notification pipeline.
