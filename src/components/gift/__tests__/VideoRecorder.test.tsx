import { act, fireEvent, render, screen } from "@testing-library/react";
import { VideoRecorder } from "@/components/gift/VideoRecorder";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

const stopTrack = vi.fn();
const stream = { getTracks: () => [{ stop: stopTrack }] } as unknown as MediaStream;
let resolveMedia: (s: MediaStream) => void;

class FakeRecorder {
  static isTypeSupported = (m: string) => m.startsWith("video/mp4");
  static last: FakeRecorder | null = null;
  state: "inactive" | "recording" = "inactive";
  mimeType = "video/mp4";
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor() {
    FakeRecorder.last = this;
  }
  start() {
    this.state = "recording";
  }
  stop() {
    this.state = "inactive";
    this.ondataavailable?.({ data: new Blob([new Uint8Array(8)], { type: "video/mp4" }) });
    this.onstop?.();
  }
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  stopTrack.mockReset();
  vi.stubGlobal("MediaRecorder", FakeRecorder);
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: { getUserMedia: vi.fn(() => new Promise<MediaStream>((r) => (resolveMedia = r))) },
  });
  HTMLMediaElement.prototype.play = vi.fn(() => Promise.resolve());
  URL.createObjectURL = vi.fn(() => "blob:x");
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("releases the camera if the giver cancels while the permission prompt is open", async () => {
  render(<VideoRecorder value={null} onChange={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: /Record a video/ }));
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  await act(async () => resolveMedia(stream));
  expect(stopTrack).toHaveBeenCalled();
  expect(screen.getByRole("button", { name: /Record a video/ })).toBeInTheDocument();
});

it("releases the camera if the page goes away while the prompt is open", async () => {
  const { unmount } = render(<VideoRecorder value={null} onChange={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: /Record a video/ }));
  unmount();
  await act(async () => resolveMedia(stream));
  expect(stopTrack).toHaveBeenCalled();
});

it("stops recording by itself at 60 seconds and reports busy while recording", async () => {
  const onChange = vi.fn();
  const onBusy = vi.fn();
  render(<VideoRecorder value={null} onChange={onChange} onBusyChange={onBusy} />);
  fireEvent.click(screen.getByRole("button", { name: /Record a video/ }));
  await act(async () => resolveMedia(stream));
  fireEvent.click(await screen.findByRole("button", { name: /Start recording/ }));
  expect(onBusy).toHaveBeenLastCalledWith(true);
  await act(async () => {
    vi.advanceTimersByTime(60_500);
  });
  expect(onChange).toHaveBeenCalledTimes(1);
  expect(onChange.mock.calls[0][0].seconds).toBeLessThanOrEqual(60);
  expect(stopTrack).toHaveBeenCalled();
  expect(onBusy).toHaveBeenLastCalledWith(false);
});

it("doesn't deliver a recording after unmount", async () => {
  const onChange = vi.fn();
  const { unmount } = render(<VideoRecorder value={null} onChange={onChange} />);
  fireEvent.click(screen.getByRole("button", { name: /Record a video/ }));
  await act(async () => resolveMedia(stream));
  fireEvent.click(await screen.findByRole("button", { name: /Start recording/ }));
  unmount();
  expect(onChange).not.toHaveBeenCalled();
  expect(stopTrack).toHaveBeenCalled();
});
