import { useState } from "react";
import { Download, Loader2, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/hooks/use-toast";
import { giftVideoUrl, saveGiftVideo } from "@/lib/giftVideos";

interface GiftVideoPlayerProps {
  path: string;
  giverName: string;
}

/**
 * Gift videos stay hidden until a parent taps to watch (spec 003): no
 * thumbnail, no autoplay. The signed URL is fetched on tap and lasts 5 minutes.
 * Opening the gift (not the video) clears "New"; see GiftSection.
 */
export function GiftVideoPlayer({ path, giverName }: GiftVideoPlayerProps) {
  const [src, setSrc] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const reveal = async () => {
    setLoading(true);
    try {
      setSrc(await giftVideoUrl(path));
    } catch {
      toast({ title: "The video didn't load", description: "Check your connection and tap Watch again.", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  const save = async () => {
    setSaving(true);
    try {
      const result = await saveGiftVideo(path, giverName);
      if (result === "downloaded") toast({ title: "Video downloaded" });
    } catch {
      toast({ title: "The video wasn't saved", description: "Check your connection and try again.", variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-2">
      {src ? (
        // A personal video from family: no captions exist to offer.
        <video src={src} controls playsInline className="w-full rounded-2xl bg-foreground/5 max-h-[50vh]" />
      ) : (
        <button
          type="button"
          onClick={reveal}
          disabled={loading}
          className="w-full aspect-video rounded-2xl bg-finance-bg flex flex-col items-center justify-center gap-2 touch-target"
        >
          {loading ? <Loader2 className="w-6 h-6 animate-spin text-finance" /> : <Play className="w-8 h-8 text-finance" />}
          <span className="text-sm font-semibold">Watch video from {giverName}</span>
        </button>
      )}
      <Button variant="outline" className="w-full touch-target" onClick={save} disabled={saving}>
        {saving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Download className="w-4 h-4 mr-2" />}
        Save to phone
      </Button>
    </div>
  );
}
