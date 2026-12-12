import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";

import GiftPage from "@/pages/GiftPage";
import { GiftPageError } from "@/lib/giftPageApi";

const api = vi.hoisted(() => ({
  load: vi.fn(),
  submit: vi.fn(),
  upload: vi.fn(),
  finalize: vi.fn(),
}));

vi.mock("@/lib/giftPageApi", async (orig) => {
  const real = await orig<typeof import("@/lib/giftPageApi")>();
  return {
    ...real,
    loadGiftPage: api.load,
    submitGift: api.submit,
    uploadGiftVideo: api.upload,
    finalizeGift: api.finalize,
  };
});
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

const TOKEN = "b".repeat(43);
const SUBMIT = "I sent it · Send my note";
const OPEN = {
  kind: "open",
  page: {
    display_name: "Rosie",
    note: "Thank you for thinking of her!",
    ways: [
      { type: "ugift", value: "ABCD-1234", label: "NY 529 Direct Plan" },
      { type: "venmo", value: "@rosie-fund", label: null },
    ],
  },
};

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/gift/:token" element={<GiftPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

// Radix Checkbox measures itself; jsdom has no ResizeObserver.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

beforeEach(() => {
  Object.values(api).forEach((m) => m.mockReset());
  api.load.mockResolvedValue(OPEN);
});

it("shows the page name, note and ways to give, and marks the page noindex", async () => {
  renderAt(`/gift/${TOKEN}`);
  expect(await screen.findByRole("heading", { name: "A gift for Rosie" })).toBeInTheDocument();
  expect(screen.getByText("Thank you for thinking of her!")).toBeInTheDocument();
  expect(screen.getByText("ABCD-1234")).toBeInTheDocument();
  expect(screen.getByText("@rosie-fund")).toBeInTheDocument();
  const venmo = screen.getByRole("link", { name: "Open Venmo" });
  expect(venmo).toHaveAttribute("href", "https://venmo.com/rosie-fund?txn=pay&note=Gift%20for%20Rosie");
  expect(venmo).toHaveAttribute("target", "_blank");
  expect(venmo).toHaveAttribute("rel", "noopener noreferrer");
  expect(document.head.querySelector('meta[name="robots"]')).toHaveAttribute("content", "noindex, nofollow");
  expect(document.head.querySelector('meta[name="referrer"]')).toHaveAttribute("content", "no-referrer");
  expect(api.load).toHaveBeenCalledWith(TOKEN, null);
});

it("says on the first screen who set the page up and that Grace Flare never handles the money", async () => {
  renderAt(`/gift/${TOKEN}`);
  await screen.findByRole("heading", { name: "A gift for Rosie" });
  expect(
    screen.getByText(
      "Rosie's family set up this page for gifts toward Rosie's future. You give straight to them with the options below. Grace Flare never handles the money.",
    ),
  ).toBeInTheDocument();
});

it("names the tab for the gift and puts the app's title back on leaving", async () => {
  document.title = "Grace Flare";
  const { unmount } = renderAt(`/gift/${TOKEN}`);
  expect(document.title).toBe("Gift page");
  await screen.findByRole("heading", { name: "A gift for Rosie" });
  expect(document.title).toBe("A gift for Rosie");
  unmount();
  expect(document.title).toBe("Grace Flare");
});

it("asks for the amount first, then how to send it, then the note", async () => {
  renderAt(`/gift/${TOKEN}`);
  const headings = (await screen.findAllByRole("heading", { level: 2 })).map((h) => h.textContent);
  expect(headings).toEqual(["How much would you like to give?", "Send it", "Tell the family"]);
  expect(screen.getByText("The family confirms when it arrives.")).toBeInTheDocument();
  expect(screen.getByText(/Grace Flare never handles the money/)).toBeInTheDocument();
  expect(screen.getByText("After you send, come back to this page to add your name and a note.")).toBeInTheDocument();
});

it("labels the amount field and shows a dollar sign beside it", async () => {
  renderAt(`/gift/${TOKEN}`);
  const field = await screen.findByLabelText("Amount");
  expect(screen.getByText("Amount", { selector: "label" })).not.toHaveClass("sr-only");
  expect(field.parentElement).toHaveTextContent("$");
  fireEvent.click(screen.getByRole("button", { name: "$50" }));
  expect(field).toHaveValue("50");
});

it("flags a mistyped amount on leaving the field, not while typing, and clears it once it reads", async () => {
  renderAt(`/gift/${TOKEN}`);
  const field = await screen.findByLabelText("Amount");
  fireEvent.change(field, { target: { value: "25." } });
  expect(screen.queryByText(/Enter an amount like/)).not.toBeInTheDocument();
  fireEvent.blur(field);
  expect(screen.getByText("Enter an amount like 50 or 25.50.")).toBeInTheDocument();
  expect(field).toHaveAttribute("aria-invalid", "true");
  fireEvent.change(field, { target: { value: "25.5" } });
  expect(screen.queryByText(/Enter an amount like/)).not.toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Pay $25.50 with Venmo" })).toBeInTheDocument();

  fireEvent.change(field, { target: { value: "50 dollars" } });
  fireEvent.blur(field);
  expect(screen.getByText("Enter an amount like 50 or 25.50.")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "$100" }));
  expect(screen.queryByText(/Enter an amount like/)).not.toBeInTheDocument();
});

it("fills the amount and occasion note into the Venmo link and shows the 529 amount", async () => {
  renderAt(`/gift/${TOKEN}`);
  fireEvent.click(await screen.findByRole("button", { name: "$50" }));
  fireEvent.click(screen.getByRole("button", { name: "Birthday" }));
  const venmo = screen.getByRole("link", { name: "Pay $50 with Venmo" });
  const href = venmo.getAttribute("href")!;
  expect(href).toContain("amount=50");
  expect(href).toContain("note=Birthday%20gift%20for%20Rosie");
  expect(venmo).toHaveAttribute("rel", "noopener noreferrer");
  expect(screen.getByText("Amount: $50")).toBeInTheDocument();

  fireEvent.change(screen.getByLabelText("Amount"), { target: { value: "25.50" } });
  expect(screen.getByRole("link", { name: "Pay $25.50 with Venmo" }).getAttribute("href")).toContain("amount=25.50");
});

it("fills the Cash App amount and shows Zelle with a copy button", async () => {
  api.load.mockResolvedValue({
    kind: "open",
    page: {
      display_name: "Rosie",
      note: null,
      event: null,
      ways: [
        { type: "cashapp", value: "RosieFund", label: null },
        { type: "zelle", value: "5551234567", label: null },
      ],
    },
  });
  renderAt(`/gift/${TOKEN}`);
  fireEvent.click(await screen.findByRole("button", { name: "$50" }));
  expect(screen.getByRole("link", { name: "Pay $50 with Cash App" })).toHaveAttribute("href", "https://cash.app/$RosieFund/50");
  expect(screen.getByText("(555) 123-4567")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Copy Zelle email or phone" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "I sent it · Send my note" })).toBeInTheDocument();
});

it("fills the PayPal amount and says the note isn't carried over", async () => {
  api.load.mockResolvedValue({
    kind: "open",
    page: { display_name: "Rosie", note: null, ways: [{ type: "paypal", value: "RosieFund", label: null }] },
  });
  renderAt(`/gift/${TOKEN}?for=holiday`);
  fireEvent.click(await screen.findByRole("button", { name: "$100" }));
  expect(screen.getByRole("link", { name: "Pay $100 with PayPal" })).toHaveAttribute("href", "https://paypal.me/RosieFund/100");
  expect(screen.getByText(/PayPal won't fill in a note/)).toHaveTextContent("Holiday gift for Rosie");
});

it("says Send my note when the page only asks family to check with the parents", async () => {
  api.load.mockResolvedValue({ kind: "open", page: { display_name: "Rosie", note: null, ways: [{ type: "ask" }] } });
  renderAt(`/gift/${TOKEN}`);
  expect(await screen.findByRole("button", { name: "Send my note" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: SUBMIT })).toBeNull();
});

it("pre-selects the occasion from ?for= and ignores unknown values", async () => {
  const { unmount } = renderAt(`/gift/${TOKEN}?for=birthday`);
  expect(await screen.findByRole("button", { name: "Birthday" })).toHaveAttribute("aria-pressed", "true");
  unmount();
  renderAt(`/gift/${TOKEN}?for=wedding`);
  await screen.findByRole("heading", { name: "A gift for Rosie" });
  for (const b of ["Birthday", "Holiday", "Baby shower", "Just because", "Other"]) {
    expect(screen.getByRole("button", { name: b })).toHaveAttribute("aria-pressed", "false");
  }
});

it("requires a name and the 18+ confirmation before sending", async () => {
  renderAt(`/gift/${TOKEN}`);
  fireEvent.click(await screen.findByRole("button", { name: SUBMIT }));
  expect(await screen.findByText(/Add your name/)).toBeInTheDocument();
  expect(screen.getByText(/confirm you're 18 or older/)).toBeInTheDocument();
  expect(api.submit).not.toHaveBeenCalled();
});

it("refuses a bad email and amount without calling the server", async () => {
  renderAt(`/gift/${TOKEN}`);
  fireEvent.change(await screen.findByLabelText("Your name"), { target: { value: "Nana" } });
  fireEvent.change(screen.getByLabelText("Your email (optional)"), { target: { value: "nana@" } });
  fireEvent.change(screen.getByLabelText("Amount"), { target: { value: "12.345" } });
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(screen.getByRole("button", { name: SUBMIT }));
  expect(await screen.findByText("That email doesn't look right.")).toBeInTheDocument();
  expect(screen.getByText(/Enter an amount like/)).toBeInTheDocument();
  expect(api.submit).not.toHaveBeenCalled();
});

it("sends the note and shows the thank-you", async () => {
  api.submit.mockResolvedValue({ giftId: "g1", upload: null });
  renderAt(`/gift/${TOKEN}?for=holiday`);
  fireEvent.change(await screen.findByLabelText("Your name"), { target: { value: "  Nana   Jo " } });
  fireEvent.click(screen.getByRole("button", { name: "$50" }));
  fireEvent.change(screen.getByLabelText("Message (optional)"), { target: { value: "Love you!" } });
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(screen.getByRole("button", { name: SUBMIT }));
  expect(await screen.findByRole("heading", { name: "Thank you!" })).toBeInTheDocument();
  expect(screen.getByText("Rosie's family will see your note and confirm your gift when it arrives.")).toBeInTheDocument();
  expect(screen.queryByText(/received/i)).not.toBeInTheDocument();
  expect(api.submit).toHaveBeenCalledWith(TOKEN, {
    giver_name: "Nana Jo",
    giver_email: null,
    amount_cents: 5000,
    occasion: "holiday",
    message: "Love you!",
    video: null,
  });
});

it("says plainly when the page is rate limited", async () => {
  api.submit.mockRejectedValue(new GiftPageError("rate_limited"));
  renderAt(`/gift/${TOKEN}`);
  fireEvent.change(await screen.findByLabelText("Your name"), { target: { value: "Nana" } });
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(screen.getByRole("button", { name: SUBMIT }));
  expect(await screen.findByRole("alert")).toHaveTextContent(/try again later/);
});

it("switches to the closed state if the page closes before sending", async () => {
  api.submit.mockRejectedValue(new GiftPageError("closed"));
  renderAt(`/gift/${TOKEN}`);
  fireEvent.change(await screen.findByLabelText("Your name"), { target: { value: "Nana" } });
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(screen.getByRole("button", { name: SUBMIT }));
  expect(await screen.findByRole("heading", { name: "This gift page isn't open" })).toBeInTheDocument();
});

it("shows the closed state without the form", async () => {
  api.load.mockResolvedValue({ kind: "closed" });
  renderAt(`/gift/${TOKEN}`);
  expect(await screen.findByRole("heading", { name: "This gift page isn't open" })).toBeInTheDocument();
  expect(screen.queryByLabelText("Your name")).not.toBeInTheDocument();
});

it("offers a retry when the page can't load", async () => {
  api.load.mockRejectedValueOnce(new GiftPageError("network")).mockResolvedValueOnce(OPEN);
  renderAt(`/gift/${TOKEN}`);
  expect(await screen.findByRole("alert")).toHaveTextContent(/couldn't reach Grace Flare/);
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  await waitFor(() => expect(screen.getByRole("heading", { name: "A gift for Rosie" })).toBeInTheDocument());
});

async function fillAndPickVideo() {
  fireEvent.change(await screen.findByLabelText("Your name"), { target: { value: "Nana" } });
  const file = new File([new Uint8Array(10)], "hi.mp4", { type: "video/mp4" });
  const origCreate = document.createElement.bind(document);
  const spy = vi.spyOn(document, "createElement").mockImplementation((tag: string) => {
    const el = origCreate(tag);
    if (tag === "video") {
      Object.defineProperty(el, "duration", { value: 20 });
      Object.defineProperty(el, "src", {
        set() {
          queueMicrotask(() => (el as HTMLVideoElement).onloadedmetadata?.(new Event("loadedmetadata")));
        },
      });
    }
    return el;
  });
  fireEvent.change(screen.getByTestId("gift-video-file"), { target: { files: [file] } });
  expect(await screen.findByRole("button", { name: /Redo/ })).toBeInTheDocument();
  spy.mockRestore();
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(screen.getByRole("button", { name: SUBMIT }));
}

describe("video upload", () => {
  const origCreateUrl = URL.createObjectURL;
  const origRevokeUrl = URL.revokeObjectURL;
  beforeEach(() => {
    URL.createObjectURL = vi.fn(() => "blob:x");
    URL.revokeObjectURL = vi.fn();
    api.submit.mockResolvedValue({ giftId: "g1", upload: { path: "o/c/g1.mp4", token: "t" } });
  });
  afterEach(() => {
    URL.createObjectURL = origCreateUrl;
    URL.revokeObjectURL = origRevokeUrl;
  });

  it("uploads, finalizes and thanks the giver", async () => {
    api.upload.mockResolvedValue(undefined);
    api.finalize.mockResolvedValue("ready");
    renderAt(`/gift/${TOKEN}`);
    await fillAndPickVideo();
    expect(await screen.findByRole("heading", { name: "Thank you!" })).toHaveFocus();
    expect(api.submit.mock.calls[0][1].video).toEqual({ mime: "video/mp4", size: 10 });
    expect(screen.queryByText(/didn't upload/)).not.toBeInTheDocument();
  });

  it("keeps the note when the upload fails, and the retry uploads again", async () => {
    api.upload.mockRejectedValueOnce(new GiftPageError("network")).mockResolvedValueOnce(undefined);
    api.finalize.mockResolvedValue("ready");
    renderAt(`/gift/${TOKEN}`);
    await fillAndPickVideo();
    expect(await screen.findByText(/your video didn't upload/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Try the video again/ }));
    await waitFor(() => expect(screen.queryByText(/your video didn't upload/)).not.toBeInTheDocument());
    expect(api.upload).toHaveBeenCalledTimes(2);
    expect(api.finalize).toHaveBeenCalledTimes(1);
  });

  it("after the upload landed, the retry only finalizes", async () => {
    api.upload.mockResolvedValue(undefined);
    api.finalize.mockRejectedValueOnce(new GiftPageError("network")).mockResolvedValueOnce("ready");
    renderAt(`/gift/${TOKEN}`);
    await fillAndPickVideo();
    expect(await screen.findByText(/your video didn't upload/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Try the video again/ }));
    await waitFor(() => expect(screen.queryByText(/your video didn't upload/)).not.toBeInTheDocument());
    expect(api.upload).toHaveBeenCalledTimes(1);
    expect(api.finalize).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["the server couldn't take the video", () => api.submit.mockResolvedValue({ giftId: "g1", upload: null })],
    ["finalize says the video failed", () => { api.upload.mockResolvedValue(undefined); api.finalize.mockResolvedValue("failed"); }],
    ["the page closed during finalize", () => { api.upload.mockResolvedValue(undefined); api.finalize.mockRejectedValue(new GiftPageError("closed")); }],
  ])("tells the giver, with no retry, when %s", async (_label, setup) => {
    setup();
    renderAt(`/gift/${TOKEN}`);
    await fillAndPickVideo();
    expect(await screen.findByText(/your video didn't upload/)).toBeInTheDocument();
    expect(screen.getByText(/send the video to the parents another way/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Try the video again/ })).not.toBeInTheDocument();
  });
});

describe("a saved event from ?e=", () => {
  const EVENT_ID = "0b7e3c1a-1111-4222-8333-944455556666";
  const withEvent = (event: Record<string, unknown>) => ({
    kind: "open",
    page: { ...OPEN.page, event: { id: EVENT_ID, name: "Rosie's 1st birthday", occasion: "birthday", event_date: "2027-03-14", is_open: true, progress: null, ...event } },
  });
  const fillAndSend = async () => {
    fireEvent.change(await screen.findByLabelText("Your name"), { target: { value: "Nana" } });
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: SUBMIT }));
    await screen.findByRole("heading", { name: "Thank you!" });
  };

  it("asks the server for the event, shows its name and date, and leaves out the occasion question", async () => {
    api.load.mockResolvedValue(withEvent({}));
    renderAt(`/gift/${TOKEN}?e=${EVENT_ID}`);
    expect(await screen.findByRole("heading", { level: 1, name: "Rosie's 1st birthday" })).toBeInTheDocument();
    expect(screen.getByText(/^A gift for Rosie · /)).toBeInTheDocument();
    expect(screen.queryByText("Occasion (optional)")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Birthday" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open Venmo" }).getAttribute("href")).toContain("note=Birthday%20gift%20for%20Rosie");
    expect(api.load).toHaveBeenCalledWith(TOKEN, EVENT_ID);
  });

  it("shows the event's year only when it isn't this year", async () => {
    const thisYear = new Date().getFullYear();
    api.load.mockResolvedValue(withEvent({ event_date: `${thisYear}-03-14` }));
    const { unmount } = renderAt(`/gift/${TOKEN}?e=${EVENT_ID}`);
    expect(await screen.findByText(/^A gift for Rosie · \w+, March 14$/)).toBeInTheDocument();
    unmount();

    api.load.mockResolvedValue(withEvent({ event_date: `${thisYear + 1}-03-14` }));
    renderAt(`/gift/${TOKEN}?e=${EVENT_ID}`);
    expect(await screen.findByText(new RegExp(`^A gift for Rosie · \\w+, March 14, ${thisYear + 1}$`))).toBeInTheDocument();
  });

  it("shows amounts only when the parent turned progress on", async () => {
    api.load.mockResolvedValue(withEvent({}));
    const { unmount } = renderAt(`/gift/${TOKEN}?e=${EVENT_ID}`);
    await screen.findByRole("heading", { level: 1, name: "Rosie's 1st birthday" });
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(screen.queryByText(/ of \$/)).not.toBeInTheDocument();
    unmount();

    api.load.mockResolvedValue(withEvent({ progress: { raised_cents: 4000, goal_cents: 10000 } }));
    renderAt(`/gift/${TOKEN}?e=${EVENT_ID}`);
    expect(await screen.findByText("$40 of $100")).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toBeInTheDocument();
  });

  it("saves an open event's occasion even when the link carries ?for=", async () => {
    api.load.mockResolvedValue(withEvent({}));
    api.submit.mockResolvedValue({ giftId: "g1", upload: null });
    renderAt(`/gift/${TOKEN}?e=${EVENT_ID}&for=holiday`);
    await screen.findByRole("heading", { level: 1, name: "Rosie's 1st birthday" });
    expect(screen.queryByRole("button", { name: "Holiday" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open Venmo" }).getAttribute("href")).toContain("note=Birthday%20gift%20for%20Rosie");
    await fillAndSend();
    expect(api.submit).toHaveBeenCalledWith(TOKEN, expect.objectContaining({ event_id: EVENT_ID, occasion: "birthday" }));
  });

  it("keeps ?for= on an ended event, where the giver can still change it", async () => {
    api.load.mockResolvedValue(withEvent({ is_open: false }));
    api.submit.mockResolvedValue({ giftId: "g1", upload: null });
    renderAt(`/gift/${TOKEN}?e=${EVENT_ID}&for=holiday`);
    expect(await screen.findByRole("button", { name: "Holiday" })).toHaveAttribute("aria-pressed", "true");
    await fillAndSend();
    expect(api.submit.mock.calls[0][1]).toMatchObject({ occasion: "holiday" });
    expect(api.submit.mock.calls[0][1]).not.toHaveProperty("event_id");
  });

  it("sends the event with the gift while it's open", async () => {
    api.load.mockResolvedValue(withEvent({}));
    api.submit.mockResolvedValue({ giftId: "g1", upload: null });
    renderAt(`/gift/${TOKEN}?e=${EVENT_ID}`);
    await fillAndSend();
    expect(api.submit).toHaveBeenCalledWith(TOKEN, expect.objectContaining({ event_id: EVENT_ID, occasion: "birthday" }));
  });

  it("says an ended event has ended and sends the gift without it", async () => {
    api.load.mockResolvedValue(withEvent({ is_open: false }));
    api.submit.mockResolvedValue({ giftId: "g1", upload: null });
    renderAt(`/gift/${TOKEN}?e=${EVENT_ID}`);
    expect(await screen.findByText("This event has ended. You can still leave a gift for Rosie.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Birthday" })).toHaveAttribute("aria-pressed", "true");
    await fillAndSend();
    expect(api.submit.mock.calls[0][1]).not.toHaveProperty("event_id");
  });
});
