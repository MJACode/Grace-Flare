import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Video, Upload, RotateCcw, Trash2, Square } from "lucide-react";
import { MAX_GIFT_VIDEO_SECONDS } from "@/lib/giftPageApi";
import { formatTimeLeft, readVideoDuration, videoFileProblem } from "@/lib/giftVideoFile";

export interface RecordedVideo {
  blob: Blob;
  mime: string;
  seconds: number;
}

function pickRecorderMime(): string | null {
  if (typeof MediaRecorder === "undefined") return null;
  // H.264 + AAC first: it plays everywhere parents watch, including the iOS app.
  for (const m of ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4", "video/webm;codecs=vp8,opus", "video/webm"]) {
    if (MediaRecorder.isTypeSupported?.(m)) return m;
  }
  return null;
}

function canRecord(): boolean {
  return typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia && pickRecorderMime() !== null;
}

type Mode = "idle" | "starting" | "live" | "recording";

interface Props {
  value: RecordedVideo | null;
  onChange: (v: RecordedVideo | null) => void;
  disabled?: boolean;
  /** True while the camera is open or recording, so the form can hold Send. */
  onBusyChange?: (busy: boolean) => void;
}

/**
 * Record (or choose) a short video message. Recording stops by itself at
 * 60 seconds; chosen files are checked for type, size and length. The camera
 * is released as soon as recording ends or the component unmounts.
 */
export function VideoRecorder({ value, onChange, disabled, onBusyChange }: Props) {
  const [mode, setMode] = useState<Mode>("idle");
  const [elapsed, setElapsed] = useState(0);
  const [problem, setProblem] = useState<string | null>(null);
  const [stopped, setStopped] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const liveRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const timerRef = useRef<number | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const recordable = canRecord();
  const mountedRef = useRef(true);
  const requestRef = useRef(0);

  const stopStream = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (timerRef.current !== null) window.clearInterval(timerRef.current);
    timerRef.current = null;
  };

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      const rec = recorderRef.current;
      if (rec) {
        rec.onstop = null;
        if (rec.state === "recording") rec.stop();
      }
      stopStream();
    };
  }, []);

  useEffect(() => {
    onBusyChange?.(mode !== "idle");
  }, [mode, onBusyChange]);

  useEffect(() => {
    if (!value) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(value.blob);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [value]);

  const startCamera = async () => {
    setProblem(null);
    setMode("starting");
    const request = ++requestRef.current;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" }, audio: true });
      // Cancelled or unmounted while the permission prompt was open: release it now.
      if (request !== requestRef.current || !mountedRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      streamRef.current = stream;
      setMode("live");
      requestAnimationFrame(() => {
        if (liveRef.current) {
          liveRef.current.srcObject = stream;
          liveRef.current.play().catch(() => undefined);
        }
      });
    } catch {
      if (request !== requestRef.current || !mountedRef.current) return;
      stopStream();
      setMode("idle");
      setProblem("We couldn't open your camera. Allow camera access, or choose a video instead.");
    }
  };

  const startRecording = () => {
    const stream = streamRef.current;
    const mime = pickRecorderMime();
    if (!stream || !mime) return;
    const chunks: Blob[] = [];
    const fail = () => {
      if (recorderRef.current) recorderRef.current.onstop = null;
      recorderRef.current = null;
      stopStream();
      setMode("idle");
      setProblem("Recording stopped unexpectedly. Try again, or choose a video instead.");
    };
    let rec: MediaRecorder;
    try {
      rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 2_500_000 });
    } catch {
      fail();
      return;
    }
    recorderRef.current = rec;
    rec.onerror = fail;
    const started = Date.now();
    rec.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };
    rec.onstop = () => {
      recorderRef.current = null;
      setStopped(true);
      const seconds = Math.min((Date.now() - started) / 1000, MAX_GIFT_VIDEO_SECONDS);
      stopStream();
      setMode("idle");
      const type = rec.mimeType || mime;
      const blob = new Blob(chunks, { type });
      if (blob.size === 0) {
        setProblem("The recording came out empty. Try again, or choose a video instead.");
        return;
      }
      const issue = videoFileProblem({ type, size: blob.size }, seconds);
      if (issue) {
        setProblem(issue);
        return;
      }
      onChange({ blob, mime: type, seconds });
    };
    try {
      rec.start(1000);
    } catch {
      fail();
      return;
    }
    setElapsed(0);
    setStopped(false);
    setMode("recording");
    timerRef.current = window.setInterval(() => {
      const s = Math.floor((Date.now() - started) / 1000);
      setElapsed(s);
      if (s >= MAX_GIFT_VIDEO_SECONDS && rec.state === "recording") rec.stop();
    }, 250);
  };

  const stopRecording = () => {
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
  };

  const cancelCamera = () => {
    requestRef.current++;
    stopStream();
    setMode("idle");
  };

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setProblem(null);
    const seconds = await readVideoDuration(file);
    const issue = videoFileProblem(file, seconds, recordable);
    if (issue) {
      setProblem(issue);
      return;
    }
    onChange({ blob: file, mime: file.type, seconds: seconds as number });
  };

  const left = Math.max(0, MAX_GIFT_VIDEO_SECONDS - elapsed);
  // Spoken only twice, so a screen reader doesn't talk over the message being recorded.
  const spoken = mode === "recording" ? (left <= 10 ? "10 seconds left." : "") : stopped ? "Recording stopped." : "";

  return (
    <div className="space-y-3">
      <p role="status" className="sr-only">{spoken}</p>
      <input
        ref={fileRef}
        type="file"
        accept="video/mp4,video/quicktime,video/webm"
        className="hidden"
        onChange={onFile}
        data-testid="gift-video-file"
      />

      {value && previewUrl && mode === "idle" ? (
        <div className="space-y-2">
          {/* A personal message from the giver; there is no transcript to caption. */}
          <video src={previewUrl} controls playsInline className="w-full rounded-xl bg-muted aspect-video object-cover" />
          <div className="flex gap-2">
            <Button type="button" variant="outline" className="touch-target flex-1" disabled={disabled}
              onClick={() => {
                onChange(null);
                if (recordable) startCamera();
                else fileRef.current?.click();
              }}>
              <RotateCcw className="w-4 h-4 mr-1.5" /> Redo
            </Button>
            <Button type="button" variant="ghost" className="touch-target" disabled={disabled} onClick={() => onChange(null)}>
              <Trash2 className="w-4 h-4 mr-1.5" /> Remove
            </Button>
          </div>
        </div>
      ) : mode === "live" || mode === "recording" || mode === "starting" ? (
        <div className="space-y-2">
          <div className="relative">
            <video ref={liveRef} muted playsInline className="w-full rounded-xl bg-foreground/90 aspect-video object-cover -scale-x-100" />
            {mode === "recording" && (
              <span className="absolute top-2 right-2 rounded-full bg-background/90 px-2.5 py-1 text-xs font-semibold tabular-nums">
                {formatTimeLeft(left)} left
              </span>
            )}
          </div>
          <div className="flex gap-2">
            {mode === "recording" ? (
              <Button type="button" className="touch-target flex-1" onClick={stopRecording}>
                <Square className="w-4 h-4 mr-1.5" /> Stop
              </Button>
            ) : (
              <Button type="button" className="touch-target flex-1" disabled={mode !== "live"} onClick={startRecording}>
                <Video className="w-4 h-4 mr-1.5" /> Start recording
              </Button>
            )}
            {mode !== "recording" && (
              <Button type="button" variant="ghost" className="touch-target" onClick={cancelCamera}>Cancel</Button>
            )}
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {recordable && (
            <Button type="button" variant="outline" className="touch-target" disabled={disabled} onClick={startCamera}>
              <Video className="w-4 h-4 mr-1.5" /> Record a video
            </Button>
          )}
          <Button type="button" variant="outline" className="touch-target" disabled={disabled} onClick={() => fileRef.current?.click()}>
            <Upload className="w-4 h-4 mr-1.5" /> {recordable ? "Choose a video" : "Add a video"}
          </Button>
        </div>
      )}

      <p className="text-xs text-muted-foreground">Up to {MAX_GIFT_VIDEO_SECONDS} seconds, so keep it short. Only the parents can watch it.</p>
      {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
    </div>
  );
}
