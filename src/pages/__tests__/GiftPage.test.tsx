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
  const venmo = screen.getByRole("link", { name: /open/i });
  expect(venmo).toHaveAttribute("href", "https://venmo.com/u/rosie-fund");
  expect(venmo).toHaveAttribute("rel", "noopener noreferrer");
  expect(document.head.querySelector('meta[name="robots"]')).toHaveAttribute("content", "noindex, nofollow");
  expect(api.load).toHaveBeenCalledWith(TOKEN);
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
  fireEvent.click(await screen.findByRole("button", { name: "Send my note" }));
  expect(await screen.findByText(/Add your name/)).toBeInTheDocument();
  expect(screen.getByText(/confirm you're 18 or older/)).toBeInTheDocument();
  expect(api.submit).not.toHaveBeenCalled();
});

it("refuses a bad email and amount without calling the server", async () => {
  renderAt(`/gift/${TOKEN}`);
  fireEvent.change(await screen.findByLabelText("Your name"), { target: { value: "Nana" } });
  fireEvent.change(screen.getByLabelText("Your email (optional)"), { target: { value: "nana@" } });
  fireEvent.change(screen.getByLabelText(/How much are you giving/), { target: { value: "12.345" } });
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(screen.getByRole("button", { name: "Send my note" }));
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
  fireEvent.click(screen.getByRole("button", { name: "Send my note" }));
  expect(await screen.findByRole("heading", { name: "Thank you!" })).toBeInTheDocument();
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
  fireEvent.click(screen.getByRole("button", { name: "Send my note" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(/wait an hour/);
});

it("switches to the closed state if the page closes before sending", async () => {
  api.submit.mockRejectedValue(new GiftPageError("closed"));
  renderAt(`/gift/${TOKEN}`);
  fireEvent.change(await screen.findByLabelText("Your name"), { target: { value: "Nana" } });
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(screen.getByRole("button", { name: "Send my note" }));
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

it("keeps the note when the video upload fails and offers to retry the video", async () => {
  api.submit.mockResolvedValue({ giftId: "g1", upload: { path: "o/c/g1.mp4", token: "t" } });
  api.upload.mockRejectedValueOnce(new GiftPageError("network")).mockResolvedValueOnce(undefined);
  api.finalize.mockResolvedValue("ready");
  renderAt(`/gift/${TOKEN}`);
  fireEvent.change(await screen.findByLabelText("Your name"), { target: { value: "Nana" } });
  // Choose a file through the hidden picker (duration is read from metadata).
  const file = new File([new Uint8Array(10)], "hi.mp4", { type: "video/mp4" });
  const origCreate = document.createElement.bind(document);
  const spy = vi.spyOn(document, "createElement").mockImplementation((tag: string) => {
    const el = origCreate(tag);
    if (tag === "video") {
      Object.defineProperty(el, "duration", { value: 20 });
      Object.defineProperty(el, "src", { set() { queueMicrotask(() => (el as HTMLVideoElement).onloadedmetadata?.(new Event("loadedmetadata"))); } });
    }
    return el;
  });
  URL.createObjectURL = vi.fn(() => "blob:x");
  URL.revokeObjectURL = vi.fn();
  fireEvent.change(screen.getByTestId("gift-video-file"), { target: { files: [file] } });
  expect(await screen.findByRole("button", { name: /Redo/ })).toBeInTheDocument();
  spy.mockRestore();

  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(screen.getByRole("button", { name: "Send my note" }));
  expect(await screen.findByText(/your video didn't upload/)).toBeInTheDocument();
  expect(api.submit.mock.calls[0][1].video).toEqual({ mime: "video/mp4", size: 10 });
  fireEvent.click(screen.getByRole("button", { name: /Try the video again/ }));
  await waitFor(() => expect(screen.queryByText(/your video didn't upload/)).not.toBeInTheDocument());
  expect(api.upload).toHaveBeenCalledTimes(2);
  expect(api.finalize).toHaveBeenCalledWith(TOKEN, "g1");
});
