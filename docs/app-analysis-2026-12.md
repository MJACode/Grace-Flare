# Grace Flare — app analysis, competitors and redesign slate (2026-12-11)

Written for the founder. This covers what the app does today, where it falls
short, what competitors and the market look like, and what changed in this
pass. Everything marked **Shipped** is in the PR from branch
`claude/app-analysis-redesign-hj0z6u`. Everything under **For your decision** is
something I did not change on my own.

## 1. Where Grace Flare stands

**Strengths competitors don't match:**
- Privacy posture: email-plus VPC, COPPA direct notice, a subprocessor page,
  and one-shot AI only.
- Free partner sync.
- Offline logging with a retry queue.
- Live Activities, an Apple Watch app, and undo on delete.
- A wide product surface: Sleep and Feed Coaches, Solids with an allergen
  ladder, Baby Signs, Word Journal, Visit Prep, Growth, Leaps, Medical and
  EI records, Future Fund.

The 2026 amended COPPA Rule, enforceable from 2026-04-22, makes that privacy
stance a marketing advantage, not just compliance.

**Weaknesses found in the audit:**
- **Logging speed at 3am.** A bottle took 5 taps plus typing the same number
  on a full keyboard. Nursing has no Stop button. A one-tap Discard sat under
  Stop & Save on running timers.
- **Data accuracy.** One-tap Dirty diapers recorded a made-up "brown / soft"
  stool. Stool colour is a pediatric red-flag field that feeds the PDF report
  and Visit Prep.
- **Navigation.** There are 6 tabs (iOS guidance is ≤5). More was a flat list
  of 10 unrelated items. New Baby checklist and Analytics had **no link
  anywhere**.
- **Accessibility.** White text on the primary teal and accent orange measured
  2.7:1, below the WCAG AA minimum of 4.5:1. The shared Button was 36–44px
  tall against our 48px rule. Ghost and outline buttons hovered in saturated
  orange.
- **Consistency.** The Sleep timer and the Sleep Coach on the same screen used
  different nap/night rules. Three Flare+ perk lists disagreed with each
  other. "Cry clues" and "Cry insights" named the same feature.

## 2. Competitors (late 2026)

These come from web-search snippets. Vendor pages could not be fetched from
this session, so treat prices as ranges.

| App | What they win on | Money |
|---|---|---|
| Huckleberry | SweetSpot nap prediction, sleep plans, **Berry** AI chat (Feb 2026) | Plus ≈ $59/yr, Premium $119.99/yr |
| Nara Baby | Free, no ads, widgets, Watch, partner sync, postpartum tracking | Free |
| Napper | Adaptive daily nap chart (needs ~1 week of data) | $50–130/yr |
| Smart Sleep Coach (Pampers) | Real-time 24h schedule | ≈ $8/mo yearly |
| Baby Daybook / ParentLove | Cheap or lifetime pricing, free family sync, Siri shortcuts | $49.99 lifetime / free |
| Glow, Sprout, Kinedu | Broad trackers or activity plans | Most 1–2★ complaints: paywall nagging |
| Little Days | **Imports** from Huckleberry, Nara, Glow and others | Free |

**Table stakes we already meet:** timers, side timer, partner sync, Live
Activity, Watch, dark mode, growth charts, PDF export, milestones.

**Gaps:**
- Home and Lock Screen widgets
- Siri / App Intents logging
- Import from other trackers
- A prediction "learning period" explainer
- A night-dim mode
- A first-year keepsake, to counter the 9-month churn cliff

**What reviewers complain about across the category:** aggressive upsells,
sync failures, data loss, and white screens at 3am. Our positioning should
lean on calm, no-nag, reliable, private.

## 3. Market trends

- **AI.** Parents are interested but wary: 50% always double-check AI advice
  (Lurie Children's, 2026). One-shot insights that show their source ("based
  on your last 7 days") beat chat on trust. Our no-chat rule holds.
- **Pricing.** Cheap annual plans keep up to 36% of subscribers at year one,
  against 6.7% for expensive monthly plans (RevenueCat 2025). 82% of trials
  start on install day. This points to annual-first Flare+ at about $50–70,
  offered during onboarding.
- **iOS.** Interactive widgets, Live Activities and Watch are standard.
  iOS 26 Liquid Glass needs layered icons. App Intents for Siri AI skills are
  in developer preview. Accessibility Nutrition Labels are coming; the
  contrast fix below is a prerequisite for claiming "Sufficient Contrast".
- **Visual.** Warm palettes and rounded type (our Quicksand/Nunito) are on
  trend. The issue was contrast, not palette.

## 4. Shipped in this pass

| # | Change | Why |
|---|---|---|
| R1 | One-tap Dirty/Both diapers save colour and consistency as blank. The toast gets an **Add color** button that edits the same row. | Stops a false stool colour reaching reports. |
| R11 | Wet one-tap gets **Undo**. | Mis-taps on adjacent buttons. |
| R2/R7 | More grouped into Records / Growth & development / Insights / Account. New Baby checklist and Trends are linked again. Back links added for Signs and What Grace Flare remembers. Profile icon gets a VoiceOver label. | Lost features, wayfinding. |
| R3 | Button primitive: all sizes ≥48px, semibold labels, neutral (muted) hover on ghost and outline. Icon buttons in Medical and EI enlarged. | Brand touch-target rule, sticky orange hover on iOS. |
| R4 | Bottle amount prefills from the last bottle ("Same as last bottle"). Oz fields use the decimal keypad. | Fewest taps for the most repeated log. |
| R5 | Discard (sleep) and Reset (nursing) confirm once a timer has run ≥1 minute. | A 3am mis-tap could lose a night of sleep. |
| R6 | One shared nap/night rule (`defaultSleepTypeAt`) for the Sleep timer and the Sleep Coach. | Same moment, same answer (constitution P-V). |
| R8 | **Brand colour change:** primary teal 48% → 35% lightness (white text 4.7:1). Text on orange and amber is Deep Slate. Success and destructive darkened. Dark mode puts dark text on the bright teal. | WCAG AA. Separate commit so it can be reverted alone. |
| R14 | One source for Flare+ perks (`PREMIUM_FEATURES` / `FEATURE_GUIDE`). Name is "Cry insights" everywhere. No copy implies partner sync is paid. | Paywall trust. |

## 5. For your decision (not changed)

1. **Six tabs down to five.** Options: fold Diapers into a "Log" surface, or a
   "Grow" tab that takes in Milestones, Growth, Leaps and Signs.
2. **Paid Flare+ checkout.** StoreKit/RevenueCat, annual-first, trial at
   onboarding step 7. Needs counsel per `docs/billing-launch-kit.md`.
3. **Native work.** WidgetKit Home and Lock Screen widgets, interactive Live
   Activity Stop, Siri App Intents, a Liquid Glass layered icon, and haptics
   (`@capacitor/haptics`). Each needs an iOS build to verify.
4. **Import from Huckleberry / Nara CSV.** A new child-data intake path, so a
   legal review is needed.
5. **First-year keepsake / milestones-only mode.** The answer to the 9-month
   churn cliff.
6. **Conversational AI.** Huckleberry's Berry makes this the category's
   loudest trend. CLAUDE.md bans it. That stays a deliberate product choice
   until you say otherwise.
7. **Washington MHMDA.** Check whether feeding and allergen data counts as
   consumer health data under Washington's My Health My Data Act. The audit
   also flagged the "chat history" wording on Privacy and Subprocessors and
   in the Delete Account dialog, and the AI Assistant naming ChatGPT and Grok.
   I checked both and **neither needs a change**:
   - Pre-2026-08-28 chats are still stored, and Privacy § 2 says so.
   - Privacy § 4 and § 5 already name all three assistants.
