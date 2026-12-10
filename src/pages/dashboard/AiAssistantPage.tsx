import AiAssistantSettings from "@/components/AiAssistantSettings";
import { Sparkles } from "lucide-react";

export default function AiAssistantPage() {
  return (
    <div className="space-y-5 pb-24">
      <div>
        <h1 className="font-display text-2xl font-bold flex items-center gap-2">
          <Sparkles className="w-7 h-7 text-primary" /> AI Assistant
        </h1>
        <p className="text-muted-foreground text-sm mt-1">
          Connect your own Claude, ChatGPT or Grok so it can answer questions from your baby's logs. Read-only: it can never change or delete anything.
        </p>
      </div>
      <AiAssistantSettings />
    </div>
  );
}
