# Feature Specification: Baby Future Fund (Finance becomes gifting + accounts)

**Feature Branch**: `claude/dreamy-keller-pn9udn` (spec only; build branches per phase)

**Created**: 2026-12-09

**Status**: Draft, pending founder approval

**Input**: Founder direction (2026-12-09): "This should replace finance and call it like baby future fund. We give
education on accounts to set up, allow them to share a link to receive money and then they can deposit that money
into their baby account that they can link." Relatives open the link to "send [money] and send a message or a video
recording that they can save on their phone." On money: "create a holding account for the money … or what is better
if they link a bank account so the money goes into their bank account." Also: dissolve the standalone FutureFund
project and fold its specs into Grace Flare (see [FutureFund fold-in](../../docs/futurefund-foldin.md)).

## Why (Constitution III: Subtract Before You Add)

**Parent problem:** Relatives want to give a baby something lasting, and parents want that money to go to the
child's future. Today the money arrives as checks, Venmo, and cash in birthday cards. It sits in a checking account,
thank-yous get forgotten, and the video from Grandma lives in a text thread.

**What this replaces or simplifies:**
- The **Finance** page becomes **Baby Future Fund**. The account finder and account list (spec
  [001-finance-account-finder](../001-finance-account-finder/spec.md)) stay as the "education" half, unchanged in logic.
- It **reverses** one decision in that spec: "no contribution log". Received gifts are now logged, because a gift log
  is what parents need for thank-yous and to know what to move into the child's account.
- It absorbs FutureFund's F-007 "family pledges" and its planned gifting fee. The standalone FutureFund app is not
  built.

## Phasing

| Phase | What parents get | Money moves through Grace Flare? | Gate to start |
|-------|------------------|----------------------------------|---------------|
| **1: Gift page + gift log** | A shareable gift page. Relatives leave a message or video and choose how they'll give: straight into the child's 529 using the plan's gift code, or to the parent's own Venmo or PayPal handle. They tell us the amount; parents track it and say thank you | **No.** We only record what givers tell us | Founder approval of this spec; legal-review-log entry |
| **2: Give by card** | Relatives pay by card or Apple Pay on the gift page. The money is paid out to the parent's own bank account by a regulated payments partner. An optional giver-paid fee is our revenue | **Through a partner only.** Grace Flare never holds the funds | Phase 1 metrics hit (SC-003); partner chosen; fintech-lawyer review; security review; founder written approval |
| **3: Straight into the child's account** | Gifts go directly into the linked 529 or Trump Account | Through partner(s) | Partner integrations exist; Phase 2 live |

**Money principle (all phases):** Grace Flare MUST NOT hold, pool, or custody gift money. A "holding account" run by
Grace Flare would make us a money transmitter (state licenses in nearly every state). A regulated partner does
identity checks on the parent (KYC) and holds funds in transit.

## Sensitive Touchpoints

| Area | Touched? | Notes |
|------|----------|-------|
| Child data | **Yes** | A public gift page shows a display name the parent chooses (default: child's first name). New data: giver name, giver email (optional), messages, videos, gift amounts. Constitution II applies: same-PR disclosure updates + legal-review-log entry |
| Auth & access | **Yes** | First surface in the app readable by **people without a Grace Flare account** (link holders). Access by unguessable token, revocable |
| Money | Phase 1: read-only records. Phase 2+: **yes**, via partner | Phase 2 needs its own plan with threat model, fraud and refund handling |
| User-generated media from strangers | **Yes** | Anyone with the link can upload a video. Needs size and length limits, rate limits, and a parent-approves-first default |
| App Store | **Yes, Phase 2** | Apple rule 3.2.1(vii): in-app gifts between people need no in-app purchase only if 100% goes to the receiver. Giving happens on the web page, not in the app. Have counsel confirm before adding a giver fee |

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Parent sets up and shares a gift page (Priority: P1)

From Baby Future Fund, a parent taps "Share a gift link", picks a display name (default: the child's first name), writes
an optional note ("We're saving for Ava's first years of school"), and chooses where gifts go. Then they share the
link through the phone's share sheet.

**Why this priority**: Without a link nothing else happens; it is also the growth loop (every relative sees Grace
Flare).

**Independent Test**: For a child with the 529 marked opened, create a gift page with a Ugift code and a Venmo
handle, open the link in a logged-out browser, and confirm the page shows only the display name, note, and the two
ways to give.

**Acceptance Scenarios**:

1. **Given** a parent on Baby Future Fund, **When** they create a gift page, **Then** they get a link with an unguessable
   token and the native share sheet opens.
2. **Given** the setup screen, **When** the parent picks ways to give, **Then** the options are: 529 gift code (with
   the plan's name), Venmo handle, PayPal.me handle, or "Ask me directly". At least one is required. Choosing
   Venmo or PayPal shows a note that anyone with the link will see the handle.
3. **Given** a live gift page, **When** the parent turns it off, **Then** the link shows "This gift page is closed"
   at once, and nothing about the child shows.
4. **Given** the public page, **When** anyone opens it, **Then** it shows no birthdate, photo, last name, location,
   or any record from the baby tracker, and no ads or sponsor links.

---

### User Story 2 - Relative gives and leaves a message or video (Priority: P1)

Grandma opens the link on her phone. She sees how to give, gives using her chosen method outside Grace Flare, then
comes back and fills in: her name, the amount (optional), the occasion (birthday, holiday, just because), and a
written message or a video of up to 60 seconds recorded right there. No account needed.

**Why this priority**: This is the moment the feature exists for.

**Independent Test**: As a logged-out user, submit a $50 gift with a 30-second video; confirm the parent sees it in
the gift log and can play the video.

**Acceptance Scenarios**:

1. **Given** a giver on the gift page, **When** they submit, **Then** name is required and amount, email, and
   message or video are optional. The page thanks them and explains that the parent will see it.
2. **Given** a video, **When** it is over 60 seconds or 100 MB, **Then** the page says so before upload and offers
   to record again.
3. **Given** the same device submits more than 5 gifts in an hour to one page, **Then** further submissions are
   refused with a plain message.
4. **Given** a Phase 1 gift, **When** it is saved, **Then** the page never says money was received. It says "Thanks!
   We've let [parent display name] know."

---

### User Story 3 - Parent tracks gifts and says thank you (Priority: P1)

The parent gets a notification ("New gift for Ava from Grandma Jo"). The gift log shows each gift: who, how much,
occasion, message or video, and two checkboxes: "Received" and "Thanked". At the top: total received this year.

**Why this priority**: This is the "tracking" the founder asked for, and it closes the loop for givers.

**Independent Test**: With three gifts, one unconfirmed, mark one received and one thanked; reload on another
device as the co-parent and confirm the same state.

**Acceptance Scenarios**:

1. **Given** a new gift, **When** the parent opens the log, **Then** it's marked "New" and unconfirmed. The total
   counts only gifts marked Received.
2. **Given** a gift video, **When** the parent taps "Save to phone", **Then** the video is saved to the camera roll
   (iOS) or downloaded (web).
3. **Given** a giver left an email, **When** the parent taps "Send thanks", **Then** the phone's mail composer opens
   pre-addressed. We don't send email on the parent's behalf in Phase 1.
4. **Given** a gift the parent doesn't want (spam, wrong family), **When** they delete it, **Then** the record and its
   video are permanently removed.
5. **Given** the parent also logs a gift by hand (cash in a card), **Then** it appears in the same log.

---

### User Story 4 - Move gift money into the child's account (Priority: P2)

Received gifts that went to the parent (Venmo, PayPal, cash) show a gentle "Move to Ava's 529" step with the plan's
own contribution link. The parent marks "Moved". The total tracks moved vs. not yet moved.

**Why this priority**: This makes it a *future* fund rather than a gift list, but the page has value without it.

**Acceptance Scenarios**:

1. **Given** received gifts that weren't given via the 529 gift code, **When** the parent opens Baby Future Fund, **Then**
   one calm card shows the amount not yet moved and the linked account's contribution link. No nagging, no repeats
   (Constitution I).
2. **Given** a parent marks gifts as moved, **Then** the card disappears until a new gift arrives.

---

### User Story 6 - Parent sends a custom invite for an occasion (Priority: P1)

Ava turns 1 in March. Her mom opens Baby Future Fund, taps **Send an invite**, and picks "Birthday". The app fills in
a warm message, "Ava turns 1 on March 14! Instead of toys, we're saving for her future…", which she edits. She adds
the event name and date, picks a photo from her camera roll, and chooses a card design. The app builds a card image
on her phone and opens the share sheet with the card, her message and the gift link. She sends it from her own Mail,
Messages or WhatsApp. When Grandpa taps the link, the giving form already says "Birthday".

**Why this priority**: A personal invite tied to a moment is what gets relatives to give; a bare link rarely does.

**Independent Test**: Compose a birthday invite with a photo and a card design, share it to Mail, open the link in a
logged-out browser, and see the occasion pre-filled.

**Acceptance Scenarios**:

1. **Given** an active gift page, **When** the parent picks an occasion, **Then** a starting message for that
   occasion appears, fully editable, with the event name and date optional.
2. **Given** a composed invite, **When** the parent taps Share, **Then** the native share sheet (or, on web, the
   email app / clipboard) opens with the message, the card image if chosen, and the gift link tagged with the
   occasion.
3. **Given** a photo is chosen, **Then** it is used only on the phone to make the card. It is never uploaded to
   Grace Flare and never appears on the public page.
4. **Given** a relative opens a tagged link, **Then** the giving form pre-selects that occasion, and the giver can
   change it.
5. **Given** the gift page is off, closed or not yet created, **Then** Send an invite is not offered.

---

### User Story 5 - Give by card, paid out to the parent's bank (Priority: P3, Phase 2)

The parent connects payouts once (partner-hosted identity check and bank link). The gift page then also offers "Give
by card or Apple Pay". The partner pays out to the parent's bank. The gift log shows those gifts as Received
automatically.

**Why this priority**: The best experience for givers, but it is money movement, so it is gated.

**Acceptance Scenarios** (to be detailed in the Phase 2 plan):

1. **Given** payouts are not connected, **Then** the card option does not show.
2. **Given** a card gift, **Then** the giver sees the exact amount the parent receives, and any fee the giver pays,
   before paying. No pre-checked fee or tip (no dark patterns).
3. **Given** a refund, chargeback, or failed payout, **Then** the parent sees what happened and what to do next
   (Constitution VI).

### Edge Cases

- **Multiple children**: one gift page per child, chosen by the app's current child selection.
- **Expected baby**: the gift page works before birth (baby shower). Display name defaults to "Baby [family name]".
- **Child deleted or account deleted**: gift page, gifts, messages, and videos are deleted with it, including
  Storage objects (follow the `delete-account` Storage purge path).
- **Inactive-account purge (24 months)**: gift data is purged with the account.
- **Co-parent**: full access to Baby Future Fund, the gift page, and the log. **Caregivers** do not see Baby Future Fund
  (matches today's Finance rule).
- **Givers on the team** (e.g. a grandparent caregiver): they use the same public link. No in-app giving surface.
- **Abuse**: offensive video or message. The parent can delete it; videos are hidden until the parent opens them
  (no autoplay). Report and block by device are out of scope for v1.
- **Giver regrets a message**: they can't edit after submitting; they ask the parent to delete it.
- **Link leaks publicly**: the parent turns the page off or rotates the link (new token, old one closed).

## Requirements *(mandatory)*

### Functional Requirements

**Rename and structure**

- **FR-001**: The Finance entry points (home tile, More, onboarding "Financial planning" interest, route label) MUST
  be renamed "Baby Future Fund". `/records/financial` keeps working (redirect or alias) so existing links don't break.
- **FR-002**: Baby Future Fund MUST show, in order: gift summary and share action, the account finder, the account list.
  The account finder and account list keep their current logic, sponsors rules, and reminders.
- **FR-003**: No existing finance data or table is dropped (Constitution IV).

**Gift page (Phase 1)**

- **FR-003a**: Creating or reopening a gift page, accepting gifts, and using the gift log MUST require the child's
  owner to have Flare+, checked in the database or server path (Constitution VII), not only in the UI. The
  account finder, account list and reminders MUST stay free.
- **FR-003b**: When the owner's Flare+ ends, the public page MUST close, and every received gift, message and
  video MUST stay viewable, downloadable and deletable by the parent.
- **FR-004**: A parent or co-parent MUST be able to create one gift page per child with: display name, optional note,
  one or more ways to give (529 gift code + plan name, Venmo handle, PayPal.me handle, "Ask me directly").
- **FR-005**: The public link MUST use an unguessable token (at least 128 bits) and MUST be readable without login
  only through a narrowly scoped server path (RPC or edge function) that returns exactly the public fields. The
  public role gets no direct table access (Constitution VII).
- **FR-006**: The parent MUST be able to turn the page off and rotate the link; both take effect immediately.
- **FR-007**: The public page MUST NOT show any tracker data, birthdate, photo, last name, ads, sponsor links, or
  third-party trackers.

**Invites (Phase 1)**

- **FR-019**: Parents and co-parents with an active gift page (Flare+) MUST be able to compose an invite: occasion
  (birthday, holiday, baby shower, just because, other), an editable message starting from that occasion's template,
  optional event name and date, an optional photo, and an optional card design.
- **FR-020**: Invites MUST be sent by the parent from their own device (share sheet, email app, messages, or copy).
  Grace Flare MUST NOT send invite emails and MUST NOT collect or store relatives' contact details.
- **FR-021**: The invite link MUST be the child's gift page link plus an occasion tag limited to the fixed occasion
  list (for example `/gift/<token>?for=birthday`). An unknown tag is ignored. The tag only pre-fills the form.
- **FR-022**: The invite's photo and card MUST be made on the device and MUST NOT be uploaded or stored by Grace
  Flare. Invite text, event details and photos are not saved after sharing (nothing new is collected).
- **FR-023**: Card designs MUST use Grace Flare's brand tokens and include the child's display name, the event
  details if given, the photo if given, and a short "Give to [name]'s future" line. The card MUST NOT include the
  link token as text alone (the link travels in the message).
- **FR-024**: The gift page display name MUST start blank; the parent types the name relatives will see.

**Giving (Phase 1)**

- **FR-008**: Givers MUST be able to submit: name (required), amount, email, occasion, written message (up to 1,000
  characters), and video (up to 60 seconds and 100 MB, recorded or picked from the device).
- **FR-009**: Submissions MUST be rate-limited per page and per device or IP.
- **FR-010**: Videos MUST be stored privately and readable only by the child's owner and co-parents via short-lived
  signed URLs.

**Gift log**

- **FR-011**: Parents MUST see every gift with Received, Thanked, and Moved toggles, plus a total of received gifts
  for the current calendar year.
- **FR-012**: Parents MUST be able to add a gift by hand, edit gift fields, delete a gift (and its video), and save a
  video to the device.
- **FR-013**: A new gift MUST create one in-app notification (and push, if enabled) in a "Baby Future Fund" notification
  category that follows existing mutes, quiet hours, and the daily cap.
- **FR-014**: Every write MUST confirm success or explain the failure (Constitution VI). This includes the public
  submit form.

**Money (all phases)**

- **FR-015**: Grace Flare MUST NOT hold, pool, or custody gift funds, and MUST NOT store card or bank numbers.
- **FR-016**: Phase 2 MUST NOT start until it has its own plan covering partner choice, KYC, fraud, refunds and
  chargebacks, fees, taxes, and App Store review, and until the gate in the Phasing table is met.

**Legal and disclosure**

- **FR-017**: The Phase 1 build PR MUST include: a Privacy update (new data from people who aren't users: giver name,
  email, messages, videos; public gift page), a `/subprocessors` check, FAQ and Terms updates (user content from
  givers, acceptable use), and a `docs/legal-review-log.md` entry (Constitution II).
- **FR-018**: Every account explainer keeps "Educational, not financial or tax advice." The gift page states that
  gifts go straight to the family, not through Grace Flare (Phase 1).

### Key Entities

- **Gift page (per child)**: token, display name, note, ways to give, active flag, created and rotated timestamps.
- **Gift**: child, source (gift page or added by hand), giver name, giver email, amount, occasion, message, video
  object path, received, thanked, moved, timestamps.
- **Way to give**: type (529 code, Venmo, PayPal, ask), value, label.
- **Invite (not stored)**: occasion, message, event name and date, photo, card design. Exists only on the parent's
  device while composing.
- **Payout connection (Phase 2)**: partner account reference and status only, no bank details.

## Success Criteria *(mandatory)*

- **SC-001**: At least 30% of Flare+ parents who open Baby Future Fund create a gift page within 30 days.
- **SC-001a**: Baby Future Fund drives Flare+ upgrades: track the share of new Flare+ subscriptions started from
  the Baby Future Fund gifting card (first-party event, no third-party tracking).
- **SC-002**: Gift pages that are shared get at least 1 gift each on average within 60 days.
- **SC-003 (Phase 2 gate)**: At least 100 families have received at least one gift through a gift page, and at least
  25% of givers chose a method that sends money to the parent rather than the 529 code. That shows demand for card
  giving.
- **SC-004**: At least 50% of logged gifts are marked Thanked within 14 days.
- **SC-005**: At least 15% of givers who didn't have Grace Flare sign up within 30 days (growth loop; measured by
  referral token on signup, no third-party tracking).
- **SC-006**: Zero gift records or videos remain after a child or account is deleted (tested end-to-end).

## Assumptions

- U.S. only, matching the app.
- Display name starts blank (founder decision 2026-12-10); the parent types the name relatives see, such as a
  nickname or first name.
- Givers are adults. We don't ask age; Terms say the gift page is for adults.
- Phase 1 needs no payments partner and no new subprocessor, except possibly video transcoding (decide in plan).
- The founder's original "holding account" idea is replaced by the partner model in Phase 2 (see Money principle).

## Founder Decisions (2026-12-09)

1. **Name:** "Baby Future Fund", used for the tab, the page title and the notification category.
2. **Flare+ (decided):** education stays free; sending and receiving money is Flare+.
   - **Free for everyone:** the account finder, the account list and explainers, opened status, and reminders
     (unchanged from spec 001).
   - **Flare+ only:** the gift page and link, giving (messages, videos, every way to give), the gift log (Received,
     Thanked, Moved, total), saving videos to the phone, and the "move gift money" card. Phase 2 card giving is
     Flare+ too.
   - Free parents see one calm, clearly labeled Flare+ card in Baby Future Fund that explains gifting. No
     pre-checked upsell, no repeat prompts (Constitution I; no dark patterns).
   - Givers never pay and never see a paywall.
   - If Flare+ ends: the gift page closes (the link shows "This gift page is closed"), and nothing is deleted. The
     parent can still view, download and delete every gift, message and video already received (Constitution IV).
     Restarting Flare+ reopens the same link.
3. **Video review:** yes. Videos stay hidden until the parent opens them, with no autoplay.
4. **Venmo and PayPal handles** may be shown on the public gift page. The setup screen MUST tell the parent, in
   plain words, that anyone with the link will see them.

## Founder Decisions (2026-12-10)

1. **Custom invites:** parents compose an invite (message, event details, photo, designed card) and send it from
   their own email or messages. Grace Flare does not send invite emails. Revisit Grace Flare-sent email only if
   invites are used and parents ask for it.
2. **One page per child:** each invite tags the same link with its occasion; no per-event pages.
3. **Display name starts blank** (keeps the legal review's non-material call; see legal-review-log 2026-12-10).

## Open Decisions (founder)

1. **Phase 2 partner.** Stripe Connect is the default candidate; compare it with others in the Phase 2 plan.

## Founder Decisions (2026-12-10, redesign: "Fund" home, events, filled-in payment links)

Approved by the founder after a competitor scan (Babylist cash funds and Early Investor, Zola, Honeyfund, Ugift,
Fidelity College Gifting, Greenlight, Cash App Pools, and EarlyBird, which shut down after Acorns bought it in 2025)
and Mobbin references (Cash App "Creating a new pool", Target "Registry", Insight Timer amount chips).

1. **Payment links are filled in.** The public page asks for the amount first. Venmo, PayPal and Cash App buttons
   then open with that amount and a note ("Birthday gift for Lulu") already filled in:
   Venmo `https://venmo.com/<user>?txn=pay&amount=<n>&note=<text>`, PayPal `https://paypal.me/<name>/<n>`
   (no currency suffix; it misbehaves in the PayPal app), and Cash App `https://cash.app/$<tag>/<n>`. Ugift and Zelle
   get copy buttons with the amount shown as text. Every link format is tested on a real iPhone, including in-app
   browsers, before release.
2. **"I sent it" marks a gift Pending.** A giver's gift counts toward totals only after the parent taps Received
   (this is the existing `received` flag; givers can't set it). The app labels these gifts "To confirm".
3. **Cash App and Zelle are added as ways to give.** "Cash out" means Cash App. Grace Flare still never holds a
   balance (Money principle). Zelle has no link, so the parent's Zelle email or phone is shown, with the same
   "anyone with the link sees this" warning as Venmo and PayPal.
4. **Events are saved.** This reverses FR-022 for event details only. An event has an occasion, a name, a date, an
   optional goal, and an optional linked account. Photos and invite text are still never stored. There is still
   one link per child (decision 2026-12-10 #2): an event is `/gift/<token>?e=<event id>`. Givers' gifts carry the
   event. An event closes on its own 30 days after its date, and the parent can reopen it.
5. **Goals are private by default.** The parent can turn on "Show progress to family"; otherwise the public page
   shows no amounts.
6. **The Baby Future Fund home is reorganized**, top to bottom: fund total (confirmed, waiting to confirm, not yet
   moved), events (Active and Past), a To do list (confirm, thank, move), then accounts.
7. **No per-gift fee.** Flare+ stays the business model. The Flare+ split is unchanged: accounts are free; gift
   page, events, and the gift log are Flare+.

Delivery, one PR at a time:
- **PR 5:** filled-in links, amount-first page, "I sent it", "To confirm" label. No migration.
- **PR 6:** migration (ways `cashapp` and `zelle`, account status `skipped`, saved account details, `gift_events`,
  `gifts.event_id`), `gift-page` function changes, and the accounts redesign (spec 001 amendment).
  Founder OK before merge.
- **PR 7:** the events UI and the new home layout, plus Privacy, FAQ and legal-review-log updates for event data.
