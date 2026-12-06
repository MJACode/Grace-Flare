import { useRef, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ImagePlus, MessageSquareHeart, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { toast } from "sonner";

const BUCKET = "feedback-screenshots";
const MAX_SCREENSHOT_BYTES = 5 * 1024 * 1024;

const EXT_BY_MIME: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/heic": "heic",
  "image/heif": "heif",
  "image/gif": "gif",
};
const MIME_BY_EXT: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  heic: "image/heic",
  heif: "image/heif",
  gif: "image/gif",
};
const SCREENSHOT_ACCEPT = [...Object.keys(EXT_BY_MIME), ".heic", ".heif"].join(",");

const SCREENSHOT_TOO_LARGE =
  "That screenshot is over 5 MB. Try a smaller one, or send your feedback without it.";
const SCREENSHOT_WRONG_TYPE =
  "That file isn't a supported image. Choose a PNG, JPEG, WebP, HEIC or GIF, or send your feedback without it.";
const FEEDBACK_SENT_WITHOUT_SCREENSHOT =
  "Thanks, your feedback was sent. We couldn't attach the screenshot, so it went without it.";
const FEEDBACK_SEND_FAILED =
  "Your feedback didn't send. Check your connection and tap Send Feedback to try again.";

function fileExtension(name: string): string | null {
  const dot = name.lastIndexOf(".");
  if (dot <= 0) return null;
  const ext = name.slice(dot + 1).toLowerCase();
  return /^[a-z0-9]{1,5}$/.test(ext) ? ext : null;
}

// iOS WebViews can report an empty type for HEIC picks, so fall back to the extension.
function screenshotMime(file: File): string | null {
  const type = file.type.toLowerCase();
  if (type) return EXT_BY_MIME[type] ? type : null;
  const ext = fileExtension(file.name);
  return ext ? MIME_BY_EXT[ext] ?? null : null;
}

export function FeedbackDialog() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [screenshot, setScreenshot] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!screenshotMime(file)) {
      toast.error(SCREENSHOT_WRONG_TYPE);
      e.target.value = "";
      return;
    }
    if (file.size > MAX_SCREENSHOT_BYTES) {
      toast.error(SCREENSHOT_TOO_LARGE);
      e.target.value = "";
      return;
    }
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setScreenshot(file);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const removeScreenshot = () => {
    setScreenshot(null);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const removeOrphanedScreenshot = async (path: string) => {
    try {
      const { error } = await supabase.storage.from(BUCKET).remove([path]);
      if (error) console.error("Failed to remove orphaned feedback screenshot", error);
    } catch (err) {
      console.error("Failed to remove orphaned feedback screenshot", err);
    }
  };

  const handleSubmit = async () => {
    if (!message.trim() || !user) return;
    setSending(true);

    let screenshotPath: string | null = null;
    let screenshotDropped = false;

    try {
      if (screenshot) {
        const mime = screenshotMime(screenshot) ?? "image/png";
        const ext = fileExtension(screenshot.name) ?? EXT_BY_MIME[mime];
        const path = `${user.id}/${Date.now()}.${ext}`;
        try {
          const { error: uploadError } = await supabase.storage
            .from(BUCKET)
            .upload(path, screenshot, { contentType: mime, upsert: false });
          if (uploadError) {
            console.error("Feedback screenshot upload failed", uploadError);
            screenshotDropped = true;
          } else {
            screenshotPath = path;
          }
        } catch (err) {
          console.error("Feedback screenshot upload failed", err);
          screenshotDropped = true;
        }
      }

      const { error } = await supabase.from("feedback").insert({
        user_id: user.id,
        message: message.trim(),
        // Only send the column when there is a path, so text-only feedback
        // keeps working even if the migration adding it hasn't applied yet.
        ...(screenshotPath ? { screenshot_path: screenshotPath } : {}),
      });

      if (error) {
        console.error("Feedback insert failed", error);
        if (screenshotPath) await removeOrphanedScreenshot(screenshotPath);
        toast.error(FEEDBACK_SEND_FAILED);
        return;
      }
    } catch (err) {
      console.error("Feedback send failed", err);
      if (screenshotPath) await removeOrphanedScreenshot(screenshotPath);
      toast.error(FEEDBACK_SEND_FAILED);
      return;
    } finally {
      setSending(false);
    }

    if (screenshotDropped) {
      toast.success(FEEDBACK_SENT_WITHOUT_SCREENSHOT);
    } else {
      toast.success("Thank you for your feedback! 💛");
    }
    setMessage("");
    removeScreenshot();
    setOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" className="w-full gap-2 min-h-[48px]">
          <MessageSquareHeart className="w-4 h-4" /> Share Feedback
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Share Your Feedback</DialogTitle>
        </DialogHeader>
        <DialogDescription>
          Tell us what you love, what's confusing, or what you'd like to see next.
        </DialogDescription>
        <Textarea
          placeholder="Your feedback..."
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          maxLength={1000}
          rows={4}
        />

        {/* Screenshot attachment */}
        <input
          ref={fileInputRef}
          type="file"
          accept={SCREENSHOT_ACCEPT}
          className="hidden"
          onChange={handleFileChange}
        />
        {previewUrl ? (
          <div className="relative rounded-lg overflow-hidden border border-border">
            <img src={previewUrl} alt="Screenshot preview" className="w-full max-h-40 object-cover" />
            <button
              type="button"
              onClick={removeScreenshot}
              className="touch-target absolute top-0 right-0 flex items-center justify-center"
              aria-label="Remove screenshot"
            >
              <span className="w-7 h-7 rounded-full bg-background/80 flex items-center justify-center hover:bg-background transition-colors">
                <X className="w-4 h-4" />
              </span>
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="touch-target flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors"
          >
            <ImagePlus className="w-4 h-4" />
            Attach a screenshot (optional)
          </button>
        )}

        <Button onClick={handleSubmit} disabled={!message.trim() || sending} className="w-full min-h-[48px]">
          {sending ? "Sending..." : "Send Feedback"}
        </Button>
      </DialogContent>
    </Dialog>
  );
}
