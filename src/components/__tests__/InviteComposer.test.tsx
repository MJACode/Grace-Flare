import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { InviteComposer } from "@/components/financial/InviteComposer";

const mocks = vi.hoisted(() => ({ share: vi.fn(), copy: vi.fn(), render: vi.fn(), loadPhoto: vi.fn() }));

vi.mock("@/lib/giftInviteShare", async (orig) => ({
  ...(await orig<typeof import("@/lib/giftInviteShare")>()),
  shareInvite: mocks.share,
  copyInviteText: mocks.copy,
}));
vi.mock("@/lib/giftInviteCard", async (orig) => ({
  ...(await orig<typeof import("@/lib/giftInviteCard")>()),
  renderInviteCard: mocks.render,
  loadPhoto: mocks.loadPhoto,
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

const PAGE = `https://graceflare.com/gift/${"a".repeat(43)}`;

beforeEach(() => {
  Object.values(mocks).forEach((m) => m.mockReset());
  mocks.render.mockResolvedValue(new Blob(["card"], { type: "image/jpeg" }));
  mocks.share.mockResolvedValue("shared");
  URL.createObjectURL = vi.fn(() => "blob:card");
  URL.revokeObjectURL = vi.fn();
});

function open() {
  return render(<InviteComposer open onOpenChange={vi.fn()} displayName="Ava" pageUrl={PAGE} />);
}

it("starts from the just-because template and shares the card with the tagged link", async () => {
  open();
  expect(screen.getByRole("button", { name: "Just because" })).toHaveAttribute("aria-pressed", "true");
  const message = screen.getByLabelText("Message") as HTMLTextAreaElement;
  expect(message.value).toMatch(/^We've been thinking about how lucky Ava is to have you\./);
  expect(message.value).toContain("The link opens Ava's gift page on Grace Flare. Gifts go straight to us, never through the app.");
  await screen.findByAltText(/Invite card preview/);
  fireEvent.click(screen.getByRole("button", { name: /Share invite/ }));
  await waitFor(() => expect(mocks.share).toHaveBeenCalled());
  const arg = mocks.share.mock.calls[0][0];
  expect(arg.text).toContain(`${PAGE}?for=just_because`);
  expect(arg.title).toBe("A note from Ava's family");
  expect(arg.text.startsWith(message.value)).toBe(true);
  expect(arg.card).toBeInstanceOf(Blob);
  expect(mocks.render).toHaveBeenCalledWith(expect.objectContaining({ name: "Ava", occasion: "just_because", design: "garden" }));
});

it("switches template and link tag with the occasion until the parent edits", async () => {
  open();
  fireEvent.click(screen.getByRole("button", { name: "Holiday" }));
  const message = screen.getByLabelText("Message") as HTMLTextAreaElement;
  expect(message.value).toMatch(/^Happy holidays/);
  fireEvent.change(message, { target: { value: "My own words" } });
  fireEvent.click(screen.getByRole("button", { name: "Baby shower" }));
  expect(message.value).toBe("My own words");
  fireEvent.click(screen.getByRole("button", { name: "Use suggested message" }));
  expect(message.value).toMatch(/welcome Ava/);
  fireEvent.click(screen.getByRole("button", { name: "No card" }));
  fireEvent.click(screen.getByRole("button", { name: /Share invite/ }));
  await waitFor(() => expect(mocks.share).toHaveBeenCalled());
  expect(mocks.share.mock.calls[0][0].text).toContain("?for=baby_shower");
  expect(mocks.share.mock.calls[0][0].card).toBeNull();
});

it("uses a saved event's own occasion and offers no occasion picker", async () => {
  render(
    <InviteComposer
      open
      onOpenChange={vi.fn()}
      displayName="Ava"
      pageUrl={PAGE}
      event={{ id: "ev-1", occasion: "baby_shower", name: "Ava's shower", event_date: null }}
    />,
  );
  expect(screen.queryByRole("group", { name: "Occasion" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Just because" })).not.toBeInTheDocument();
  expect(screen.getByText("To change these, edit the event.")).toBeInTheDocument();
  expect((screen.getByLabelText("Message") as HTMLTextAreaElement).value).toMatch(/welcome Ava/);
  await screen.findByAltText(/Invite card preview/);
  expect(mocks.render).toHaveBeenCalledWith(expect.objectContaining({ occasion: "baby_shower", eventName: "Ava's shower" }));
  fireEvent.click(screen.getByRole("button", { name: /Share invite/ }));
  await waitFor(() => expect(mocks.share).toHaveBeenCalled());
  const link = new URL(mocks.share.mock.calls[0][0].text.match(/https:\/\/\S+/)![0]);
  expect(link.searchParams.get("e")).toBe("ev-1");
  expect(link.searchParams.get("for")).toBe("baby_shower");
});

it("explains the copy fallback, including the downloaded card", async () => {
  mocks.share.mockResolvedValue("copied");
  open();
  await screen.findByAltText(/Invite card preview/);
  fireEvent.click(screen.getByRole("button", { name: /Share invite/ }));
  expect(await screen.findByText(/card saved to your downloads/)).toBeInTheDocument();
});

it("says so if the card can't be drawn, and still lets the parent send", async () => {
  mocks.render.mockRejectedValue(new Error("no canvas"));
  open();
  expect(await screen.findByRole("alert")).toHaveTextContent(/couldn't draw the card/);
  expect(screen.getByRole("button", { name: /Share invite/ })).toBeEnabled();
});

it("refuses a non-image file as the photo", async () => {
  open();
  const file = new File(["x"], "notes.pdf", { type: "application/pdf" });
  fireEvent.change(screen.getByTestId("invite-photo-file"), { target: { files: [file] } });
  expect(await screen.findByRole("alert")).toHaveTextContent(/Choose a photo/);
});

it("offers an email draft with the message and link", () => {
  open();
  const email = screen.getByRole("link", { name: /Email/ });
  expect(email.getAttribute("href")).toMatch(/^mailto:\?subject=A%20note%20from%20Ava's%20family&body=.*for%3Djust_because/);
  fireEvent.change(screen.getByLabelText("Event name (optional)"), { target: { value: "Ava's 1st birthday" } });
  expect(screen.getByRole("link", { name: /Email/ }).getAttribute("href")).toMatch(/^mailto:\?subject=Ava's%201st%20birthday&body=/);
});

it("keeps the copied note's live region mounted so it's announced", async () => {
  mocks.copy.mockResolvedValue(undefined);
  open();
  const region = document.querySelector("[aria-live='polite']") as HTMLElement;
  expect(region).toBeEmptyDOMElement();
  fireEvent.click(screen.getByRole("button", { name: /Copy message/ }));
  await waitFor(() => expect(region).toHaveTextContent("Message and link copied."));
});

it("holds Share while a photo is opening, then draws the card with it", async () => {
  let finish: (c: HTMLCanvasElement) => void = () => undefined;
  mocks.loadPhoto.mockReturnValue(new Promise((r) => (finish = r)));
  open();
  await screen.findByAltText(/Invite card preview/);
  const file = new File(["x"], "ava.jpg", { type: "image/jpeg" });
  fireEvent.change(screen.getByTestId("invite-photo-file"), { target: { files: [file] } });
  expect(await screen.findByText("Adding your photo to the card…")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /Share invite/ })).toBeDisabled();
  const photo = document.createElement("canvas");
  finish(photo);
  await waitFor(() => expect(mocks.render).toHaveBeenLastCalledWith(expect.objectContaining({ photo })));
  await waitFor(() => expect(screen.getByRole("button", { name: /Share invite/ })).toBeEnabled());
});

it("uses only the latest photo when two picks finish out of order", async () => {
  const resolvers: ((c: HTMLCanvasElement) => void)[] = [];
  mocks.loadPhoto.mockImplementation(() => new Promise((r) => resolvers.push(r)));
  open();
  const input = screen.getByTestId("invite-photo-file");
  fireEvent.change(input, { target: { files: [new File(["a"], "a.jpg", { type: "image/jpeg" })] } });
  fireEvent.change(input, { target: { files: [new File(["b"], "b.jpg", { type: "image/jpeg" })] } });
  const first = document.createElement("canvas");
  first.width = 10;
  const second = document.createElement("canvas");
  resolvers[1](second);
  await waitFor(() => expect(mocks.render).toHaveBeenLastCalledWith(expect.objectContaining({ photo: second })));
  resolvers[0](first);
  await waitFor(() => expect(first.width).toBe(0)); // stale photo released, not used
  expect(mocks.render).not.toHaveBeenCalledWith(expect.objectContaining({ photo: first }));
});

it("disables Share, Copy and Email when the message is too long", () => {
  open();
  fireEvent.change(screen.getByLabelText("Message"), { target: { value: "x".repeat(601) } });
  expect(screen.getByRole("button", { name: /Share invite/ })).toBeDisabled();
  expect(screen.getByRole("button", { name: /Copy message/ })).toBeDisabled();
  expect(screen.getByRole("button", { name: /Email/ })).toBeDisabled();
  expect(screen.queryByRole("link", { name: /Email/ })).not.toBeInTheDocument();
});

it("points to Copy or Email when sharing doesn't open", async () => {
  mocks.share.mockResolvedValue("unavailable");
  open();
  await screen.findByAltText(/Invite card preview/);
  fireEvent.click(screen.getByRole("button", { name: /Share invite/ }));
  expect(await screen.findByText(/Use Copy message or Email instead/)).toBeInTheDocument();
});
