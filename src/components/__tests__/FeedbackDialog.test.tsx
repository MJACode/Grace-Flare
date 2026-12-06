import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { FeedbackDialog } from "@/components/FeedbackDialog";

const h = vi.hoisted(() => ({
  upload: vi.fn(),
  remove: vi.fn(),
  getPublicUrl: vi.fn(),
  insert: vi.fn(),
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
}));

vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "user-1" } }) }));
vi.mock("sonner", () => ({ toast: { error: h.toastError, success: h.toastSuccess } }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    storage: {
      from: () => ({ upload: h.upload, remove: h.remove, getPublicUrl: h.getPublicUrl }),
    },
    from: () => ({ insert: h.insert }),
  },
}));

const NOW = 1_700_000_000_000;

const imageFile = (name: string, type: string, size = 1024) => {
  const file = new File(["x"], name, { type });
  Object.defineProperty(file, "size", { value: size });
  return file;
};

const openDialog = () => {
  render(<FeedbackDialog />);
  fireEvent.click(screen.getByRole("button", { name: /Share Feedback/ }));
  fireEvent.change(screen.getByPlaceholderText("Your feedback..."), { target: { value: "  Love it  " } });
};

const fileInput = () => document.querySelector('input[type="file"]') as HTMLInputElement;

const attach = (file: File) => fireEvent.change(fileInput(), { target: { files: [file] } });

const send = () => fireEvent.click(screen.getByRole("button", { name: "Send Feedback" }));

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(Date, "now").mockReturnValue(NOW);
  vi.spyOn(console, "error").mockImplementation(() => {});
  URL.createObjectURL = vi.fn(() => "blob:preview");
  URL.revokeObjectURL = vi.fn();
  h.upload.mockResolvedValue({ data: { path: "p" }, error: null });
  h.remove.mockResolvedValue({ data: [], error: null });
  h.insert.mockResolvedValue({ error: null });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("FeedbackDialog", () => {
  it("limits the picker to the bucket's image types", () => {
    openDialog();
    expect(fileInput().accept).toBe(
      "image/png,image/jpeg,image/webp,image/heic,image/heif,image/gif,.heic,.heif",
    );
  });

  it("rejects a screenshot over 5 MB and sends text only", async () => {
    openDialog();
    attach(imageFile("big.png", "image/png", 5 * 1024 * 1024 + 1));

    expect(h.toastError).toHaveBeenCalledWith(
      "That screenshot is over 5 MB. Try a smaller one, or send your feedback without it.",
    );
    expect(screen.queryByAltText("Screenshot preview")).not.toBeInTheDocument();

    send();
    await waitFor(() => expect(h.insert).toHaveBeenCalledTimes(1));
    expect(h.upload).not.toHaveBeenCalled();
    expect(h.insert).toHaveBeenCalledWith({ user_id: "user-1", message: "Love it", screenshot_path: null });
  });

  it("accepts exactly 5 MB", () => {
    openDialog();
    attach(imageFile("ok.png", "image/png", 5 * 1024 * 1024));
    expect(h.toastError).not.toHaveBeenCalled();
    expect(screen.getByAltText("Screenshot preview")).toBeInTheDocument();
  });

  it("rejects a non-image file", () => {
    openDialog();
    attach(imageFile("notes.pdf", "application/pdf"));
    expect(h.toastError).toHaveBeenCalledWith(expect.stringMatching(/isn't a supported image/));
    expect(screen.queryByAltText("Screenshot preview")).not.toBeInTheDocument();
  });

  it("rejects an image type the bucket doesn't allow", () => {
    openDialog();
    attach(imageFile("logo.svg", "image/svg+xml"));
    expect(h.toastError).toHaveBeenCalledWith(expect.stringMatching(/isn't a supported image/));
  });

  it("uploads under the user's folder and stores the private path, never a public URL", async () => {
    openDialog();
    attach(imageFile("Shot.PNG", "image/png"));
    send();

    await waitFor(() => expect(h.insert).toHaveBeenCalledTimes(1));
    expect(h.upload).toHaveBeenCalledWith(`user-1/${NOW}.png`, expect.any(File), {
      contentType: "image/png",
      upsert: false,
    });
    expect(h.insert).toHaveBeenCalledWith({
      user_id: "user-1",
      message: "Love it",
      screenshot_path: `user-1/${NOW}.png`,
    });
    expect(h.getPublicUrl).not.toHaveBeenCalled();
    expect(h.remove).not.toHaveBeenCalled();
    expect(h.toastSuccess).toHaveBeenCalledWith(expect.stringMatching(/Thank you/));
  });

  it("derives the extension from the MIME type when the filename has none", async () => {
    openDialog();
    attach(imageFile("image", "image/jpeg"));
    send();
    await waitFor(() => expect(h.insert).toHaveBeenCalledTimes(1));
    expect(h.upload.mock.calls[0][0]).toBe(`user-1/${NOW}.jpg`);
  });

  it("accepts a HEIC pick with an empty MIME type and uploads it as image/heic", async () => {
    openDialog();
    attach(imageFile("IMG_0001.HEIC", ""));
    send();
    await waitFor(() => expect(h.insert).toHaveBeenCalledTimes(1));
    expect(h.upload).toHaveBeenCalledWith(`user-1/${NOW}.heic`, expect.any(File), {
      contentType: "image/heic",
      upsert: false,
    });
  });

  it("sends text only when the upload fails, and says so", async () => {
    h.upload.mockResolvedValueOnce({ data: null, error: { message: "Payload too large" } });
    openDialog();
    attach(imageFile("shot.png", "image/png"));
    send();

    await waitFor(() => expect(h.insert).toHaveBeenCalledTimes(1));
    expect(h.insert).toHaveBeenCalledWith({ user_id: "user-1", message: "Love it", screenshot_path: null });
    expect(h.remove).not.toHaveBeenCalled();
    expect(h.toastSuccess).toHaveBeenCalledWith(
      "Thanks, your feedback was sent. We couldn't attach the screenshot, so it went without it.",
    );
  });

  it("removes the uploaded screenshot when the insert fails and keeps the dialog open to retry", async () => {
    h.insert.mockResolvedValueOnce({ error: { message: "new row violates check constraint" } });
    openDialog();
    attach(imageFile("shot.png", "image/png"));
    send();

    await waitFor(() => expect(h.remove).toHaveBeenCalledWith([`user-1/${NOW}.png`]));
    expect(h.toastError).toHaveBeenCalledWith(
      "Your feedback didn't send. Check your connection and tap Send Feedback to try again.",
    );
    expect(h.toastSuccess).not.toHaveBeenCalled();
    expect(screen.getByPlaceholderText("Your feedback...")).toHaveValue("  Love it  ");
    expect(screen.getByAltText("Screenshot preview")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: "Send Feedback" })).toBeEnabled());

    send();
    await waitFor(() => expect(h.insert).toHaveBeenCalledTimes(2));
    expect(h.upload).toHaveBeenCalledTimes(2);
    expect(h.toastSuccess).toHaveBeenCalledTimes(1);
  });

  it("logs a failed cleanup instead of swallowing it", async () => {
    h.insert.mockResolvedValueOnce({ error: { message: "boom" } });
    h.remove.mockResolvedValueOnce({ data: null, error: { message: "denied" } });
    openDialog();
    attach(imageFile("shot.png", "image/png"));
    send();

    await waitFor(() => expect(h.toastError).toHaveBeenCalled());
    expect(console.error).toHaveBeenCalledWith(
      "Failed to remove orphaned feedback screenshot",
      { message: "denied" },
    );
  });
});
