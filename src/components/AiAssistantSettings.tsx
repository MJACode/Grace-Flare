import { Link, useNavigate } from "react-router-dom";
import { useMcpConnections } from "@/hooks/useMcpConnections";
import { usePremium, FLARE_PLUS_EARLY_ACCESS } from "@/hooks/usePremium";
import {
  MCP_SERVER_URL,
  SETUP_GUIDES,
  TRY_ASKING,
  assistantDisplayName,
} from "@/lib/aiAssistantGuides";
import { Capacitor } from "@capacitor/core";
import { Clipboard } from "@capacitor/clipboard";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "@/hooks/use-toast";
import { ToastAction } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { Copy, Plug, Trash2, Lock, MessageCircleQuestion } from "lucide-react";
import { format } from "date-fns";

const triggerClass =
  "touch-target h-full rounded-lg font-bold data-[state=active]:bg-primary/15 data-[state=active]:text-primary data-[state=active]:shadow-sm";

export default function AiAssistantSettings() {
  const { data: connections = [], isLoading, isError, revoke } = useMcpConnections();
  const { isPremium, isLoading: premiumLoading } = usePremium();
  const navigate = useNavigate();

  const copyText = async (text: string) => {
    try {
      if (Capacitor.isNativePlatform()) {
        await Clipboard.write({ string: text });
      } else {
        await navigator.clipboard.writeText(text);
      }
      toast({ title: "Server URL copied" });
    } catch (err) {
      toast({
        title: "Couldn't copy the server URL",
        description: `${err instanceof Error ? err.message : "Clipboard unavailable."} Press and hold the URL to copy it yourself.`,
        variant: "destructive",
      });
    }
  };

  // Free tier sees the URL but never copies it: a URL they can't authorize
  // against would only fail later inside their assistant, with no Flare+ CTA.
  const showFlarePlusOnlyToast = () => {
    toast({
      title: "Connecting your AI assistant is a Flare+ feature",
      description: FLARE_PLUS_EARLY_ACCESS
        ? "Flare+ lets your own Claude, ChatGPT or Grok read your tracked data over a secure, read-only connection. It's free during early access."
        : "Upgrade to let your own Claude, ChatGPT or Grok read your tracked data over a secure, read-only connection.",
      action: (
        <ToastAction altText={FLARE_PLUS_EARLY_ACCESS ? "See Flare+" : "Upgrade to Flare+"} onClick={() => navigate("/upgrade")}>
          {FLARE_PLUS_EARLY_ACCESS ? "See Flare+" : "Upgrade"}
        </ToastAction>
      ),
    });
  };

  const locked = !premiumLoading && !isPremium;

  return (
    <div className="space-y-5">
      {locked && (
        <div className="rounded-xl border border-primary/20 bg-primary/5 p-4 space-y-3">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-primary" />
            <p className="text-sm font-semibold">Flare+ unlocks this</p>
          </div>
          <p className="text-sm text-muted-foreground leading-relaxed">
            {FLARE_PLUS_EARLY_ACCESS
              ? "Connecting your own AI assistant is part of Flare+, free during early access. Your assistant can then read your tracked logs over a secure, read-only connection."
              : "Connecting your own AI assistant is part of Flare+. Upgrade once and your assistant can read your tracked logs over a secure, read-only connection."}
          </p>
          <Button asChild size="sm" className="w-full touch-target">
            <Link to="/upgrade">See Flare+</Link>
          </Button>
        </div>
      )}

      <Card className="border-0 bg-card">
        <CardContent className="p-4 space-y-2">
          <h2 className="text-base font-bold flex items-center gap-2">
            Server URL
            {locked && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-muted-foreground">
                <Lock className="w-3 h-3" /> Flare+
              </span>
            )}
          </h2>
          <div
            className={cn(
              "flex items-center gap-2 bg-muted/50 rounded-lg pl-3 min-h-[48px]",
              locked && "opacity-60 cursor-pointer",
            )}
            onClick={locked ? showFlarePlusOnlyToast : undefined}
            role={locked ? "button" : undefined}
            aria-label={locked ? "Server URL — Flare+ only" : undefined}
          >
            <Plug className="w-4 h-4 text-primary shrink-0" />
            {/* Monospace on purpose: a copyable URL needs l/1/I to stay distinguishable. */}
            <p className="text-sm truncate flex-1 font-mono">{MCP_SERVER_URL}</p>
            <Button
              variant="ghost"
              size="icon"
              className="touch-target shrink-0"
              onClick={(e) => {
                e.stopPropagation();
                if (locked) showFlarePlusOnlyToast();
                else copyText(MCP_SERVER_URL);
              }}
              aria-label={locked ? "Copy disabled — Flare+ only" : "Copy server URL"}
            >
              <Copy className="w-4 h-4" />
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            {locked
              ? FLARE_PLUS_EARLY_ACCESS
                ? "Available with Flare+, free during early access."
                : "Available with Flare+. Upgrade to copy this URL and connect your assistant."
              : "Copy this, then follow the steps for your assistant below."}
          </p>
        </CardContent>
      </Card>

      <Card className="border-0 bg-card">
        <CardContent className="p-4 space-y-3">
          <h2 className="text-base font-bold">Choose your assistant</h2>
          <Tabs defaultValue={SETUP_GUIDES[0].id} className="w-full">
            <TabsList className="grid w-full grid-cols-3 h-14 p-1 bg-muted/60">
              {SETUP_GUIDES.map((guide) => (
                <TabsTrigger key={guide.id} value={guide.id} className={triggerClass}>
                  {guide.name}
                </TabsTrigger>
              ))}
            </TabsList>
            {SETUP_GUIDES.map((guide) => (
              <TabsContent key={guide.id} value={guide.id} className="mt-4 space-y-3">
                <ol className="space-y-3">
                  {guide.steps.map((step, i) => (
                    <li key={i} className="flex items-start gap-3">
                      <span
                        aria-hidden
                        className="w-6 h-6 rounded-full bg-primary/10 text-primary text-xs font-bold flex items-center justify-center shrink-0"
                      >
                        {i + 1}
                      </span>
                      <p className="text-sm leading-relaxed min-w-0 break-words pt-0.5">{step}</p>
                    </li>
                  ))}
                </ol>
                <p className="text-xs text-muted-foreground">{guide.note}</p>
              </TabsContent>
            ))}
          </Tabs>
        </CardContent>
      </Card>

      <Card className="border-0 bg-card">
        <CardContent className="p-4 space-y-3">
          <h2 className="text-base font-bold">Try asking</h2>
          <ul className="space-y-2">
            {TRY_ASKING.map((example) => (
              <li key={example} className="flex items-start gap-2">
                <MessageCircleQuestion className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                <p className="text-sm italic">"{example}"</p>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      <Card className="border-0 bg-card">
        <CardContent className="p-4 space-y-2">
          <h2 className="text-base font-bold">Connected assistants</h2>
          {isLoading ? (
            <div className="bg-muted/50 rounded-lg px-3 py-3">
              <p className="text-sm text-muted-foreground animate-pulse">Loading connections…</p>
            </div>
          ) : isError ? (
            <div className="bg-muted/50 rounded-lg px-3 py-3">
              <p className="text-sm text-muted-foreground">
                Couldn't load your connected assistants. Check your connection and reopen this page.
              </p>
            </div>
          ) : connections.length === 0 ? (
            <div className="bg-muted/50 rounded-lg px-3 py-3">
              <p className="text-sm text-muted-foreground">No assistants connected yet.</p>
            </div>
          ) : (
            connections.map((conn) => {
              const isRevoked = !!conn.revoked_at;
              return (
                <div
                  key={conn.id}
                  className={cn(
                    "flex items-center justify-between gap-2 bg-muted/50 rounded-lg px-3 py-2 min-h-[48px]",
                    isRevoked && "opacity-50",
                  )}
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold flex items-center gap-2 truncate">
                      {assistantDisplayName(conn.client_name)}
                      {isRevoked && (
                        <span className="label-caps text-muted-foreground">Disconnected</span>
                      )}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Connected {format(new Date(conn.created_at), "MMM d, yyyy")}
                      {" · "}
                      {conn.last_used_at
                        ? `Last used ${format(new Date(conn.last_used_at), "MMM d, yyyy")}`
                        : "Never used"}
                    </p>
                  </div>
                  {!isRevoked && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="touch-target text-destructive text-sm gap-1 shrink-0"
                      onClick={() => revoke.mutate(conn.id)}
                      disabled={revoke.isPending}
                    >
                      <Trash2 className="w-4 h-4" /> Disconnect
                    </Button>
                  )}
                </div>
              );
            })
          )}
        </CardContent>
      </Card>

      {/* LEGAL: reviewed copy (2026-12-10) */}
      <p className="text-xs text-muted-foreground leading-relaxed">
        Answers come from your assistant, can be wrong, and aren't medical advice. Ask your pediatrician about health concerns. When you connect your own AI assistant, your child's data is sent to it and handled under your own agreement and settings with the company that provides it (for example Anthropic for Claude, OpenAI for ChatGPT, xAI for Grok), including whether it can be used to train their AI. Check that setting before you connect. This is separate from how Grace Flare uses AI inside the app. Disconnect any time on this page.
      </p>
    </div>
  );
}
