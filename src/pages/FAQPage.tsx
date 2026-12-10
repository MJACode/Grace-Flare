import { Link } from "react-router-dom";
import { ArrowLeft, ChevronDown } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";

const FAQS = [
  {
    q: "Is Grace Flare a medical app?",
    a: "No. Grace Flare is an informational tracking and reference tool. Nothing in this app constitutes medical advice, diagnosis, or treatment. Always consult your child's pediatrician or a qualified healthcare provider with any health questions or concerns.",
  },
  {
    q: "What do the AI features do?",
    a: "Grace Flare's AI features — daily briefings, weekly insights, Visit Prep questions, weekly meal ideas, and the Flare+ practice plans — provide general information based on widely-used guidelines from organisations such as the AAP, ASHA, CDC, and WHO. They draw on your child's logged activity data to make suggestions more relevant. They do not diagnose conditions, prescribe treatments, or replace professional medical assessment. Meal ideas only use foods from our built-in food list whose allergens you've marked as introduced, but they can still get things wrong, so check every ingredient and serve food in a safe size and texture.",
  },
  {
    q: "When should I call 911?",
    a: "Call 911 or go to your nearest emergency room if your child is having difficulty breathing, is unresponsive, is having a seizure, has severe swelling of the face or throat after eating, or if you are concerned about any life-threatening situation. Do not rely on this app in an emergency.",
  },
  {
    q: "What data does Grace Flare store?",
    a: "We store the information you enter: your child's name, date of birth, feeding, sleep, diaper, allergen, milestone, and health logs, the foods you're leaving out for your child, play activities you've tried, and your Sign Language progress (which signs you're working on and the days you modeled them). We also keep how you offer solids and your child's current weekly plans (a meal plan, plus the other weekly plans with Flare+). We also store your account email, any notes you add, and gifts in Baby Future Fund (gifts you log, and the name, email if given, message, amount and any video someone leaves on your gift page). Recent logs are also saved on your phone so the app works offline. See our Privacy Policy for full details.",
  },
  {
    q: "Is my child's data sent to third parties?",
    a: "Some of your child's data is processed by Anthropic, our AI service provider, to power daily briefings, weekly insights, speech-development suggestions, pediatrician visit-prep question suggestions, weekly meal ideas, and (on Flare+) the weekly Speech Class, Weekly Play Plan, and Sign Language plans. Sign Language plans use only your child's age in months and your sign progress. Meal ideas use only your child's age in months, how you offer solids, and which foods from our built-in food list fit the allergens you've introduced. Neither uses your child's name. We have a written Data Processing Addendum in place with Anthropic, accepted May 8, 2026: your data is not used to train AI models (per Anthropic's Commercial Terms and Usage Policy), inputs and outputs are retained only for a limited period of safety and abuse review per Anthropic's Usage Policy and then deleted, and any security breach must be reported to us within 48 hours. We do not sell your data and we do not share it for cross-context behavioural advertising. We also use a small number of operational service providers (hosting, transactional email, anonymous IP-country lookup at signup) listed at /subprocessors. If you choose to connect your own AI assistant (Flare+), your child's logs also go to that assistant's provider under your own account. See \"Can I connect my own Claude, ChatGPT, or Grok?\" below. See our Privacy Policy for full details.",
  },
  {
    q: "Can I connect my own Claude, ChatGPT, or Grok?",
    a: "Yes, on Flare+, if you're a parent or co-parent (caregivers can't connect one). Go to Profile → AI Assistant, copy your server address, and follow the steps for your assistant. You'll sign in to Grace Flare and approve read-only access, so your assistant can read your logs but can't add, change, or delete anything through this connection. Your child's data then goes to that assistant's provider (for example Anthropic, OpenAI, or xAI) under your own account with them. Their terms and your settings decide how it's kept and whether it can be used to train their AI, so check your assistant's data-training setting first. Copies they hold aren't removed if you delete data in Grace Flare. You can disconnect each assistant any time from the same page.",
  },
  {
    q: "What does Flare+ cost?",
    a: "Nothing right now. Flare+ is free during early access, and every account has it. Before early access ends, we'll tell you at least 30 days ahead in the app and by email, and you'll choose whether to subscribe. Nothing converts to a paid plan automatically. If you don't subscribe, you keep the free plan and all your logs.",
  },
  {
    q: "Can I share access with my partner or caregiver?",
    a: "Yes. You can invite a co-parent or caregiver via the Partner Management section in your Profile. The free plan includes one additional person; Flare+ includes four. A co-parent gets the same access you have. A caregiver logs feeds, sleep, and diapers; on Flare+ you can also give a caregiver the sleep & feed coach (nap and feed predictions). Baby Future Fund, including gifts, is shared with co-parents only. If your Flare+ subscription ends, the person who joined first keeps access and anyone else is put on hold until you restart Flare+. Going on hold doesn't delete anything. You can pause or remove anyone at any time from the same section. Deleting a child or your account deletes that data for everyone. Any offline copy on someone else's phone is cleared the next time it connects.",
  },
  {
    q: "How do I delete my child's data or my account?",
    a: "To delete one child, tap your child's name at the top, tap the pencil, then \"Delete [name]'s profile\" and type their first name to confirm. Only the account owner can do this. The records linked to that child are deleted immediately. To delete everything, go to Profile → Delete Account. Your primary records are removed within 7 days, uploaded files within 30 days, and any copies in encrypted backups are purged on our backup-rotation cycle (no longer than 30 days). Anthropic retains its copy of your AI inputs and outputs only for a limited period of safety and abuse review per its Usage Policy, then deletes them. If you're signed in on other phones, their offline copy is cleared the next time they connect. This action cannot be undone. See § 9 of our Privacy Policy for full detail.",
  },
  {
    q: "Does Grace Flare give financial advice?",
    a: "No. The Baby Future Fund section explains common types of children's savings accounts and suggests which types to look into, using only your child's birth date and your answers to four quick questions. It doesn't know your income, taxes, or state, and it doesn't recommend any specific plan, investment, or company. For advice about your situation, talk to a tax professional or a licensed financial advisor.",
  },
  {
    q: "How does gifting work?",
    a: "Gifting is part of Flare+, in Baby Future Fund. If you set up a gift page, you share one link with family. They leave a message or a short video and see how you'd like them to give: a 529 gift code, Venmo, PayPal, Cash App, Zelle, or asking you directly. The money never goes through Grace Flare; it goes straight from them to you or your child's account. You can also add a gift by hand, like a check or cash. For each gift, you track Received, Thanked, and Moved. Only you and your co-parents see gifts. Anyone with the link sees the name and note you put on the page and the ways to give, including any Venmo, PayPal or Cash App name and any Zelle email or phone, so share it only with people you trust. If you share a link for an event, they also see the event's name and date. They see the goal and how much has come in only if you turn on “Show progress to family” for that event; it's off unless you turn it on. You can turn the page off or get a new link at any time. Deleting a gift deletes its video too. If Flare+ ends, the page closes, but you can still watch, save, and delete your gifts. See § 2 and § 5 of our Privacy Policy.",
  },
  {
    q: "Why are there ads in Baby Future Fund?",
    a: "Some account cards may show an \"Open with\" button from a financial firm that pays us. These are always labeled \"Ad.\" Ads never change which accounts we suggest, never appear in your finder results, and we never send the firm anything about you or your child. We haven't reviewed the firm or its products. See § 6 of our Privacy Policy.",
  },
  {
    q: "Is Grace Flare suitable if my child has a diagnosed medical condition?",
    a: "Grace Flare is designed for general tracking and informational guidance. If your child has a diagnosed or suspected medical condition, please work closely with your healthcare team. This app should not be your primary resource for managing any medical condition.",
  },
  {
    q: "Who can I contact with questions or concerns?",
    a: "General support: support@graceflare.com. Privacy questions: privacy@graceflare.com. Children's-privacy (COPPA) requests: coppa@graceflare.com.",
  },
];

function FAQItem({ q, a }: { q: string; a: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="border-b border-border last:border-0">
      <button
        className="w-full flex items-start justify-between gap-3 py-4 text-left"
        onClick={() => setOpen(!open)}
      >
        <span className="text-sm font-medium leading-snug">{q}</span>
        <ChevronDown className={cn("w-4 h-4 shrink-0 mt-0.5 text-muted-foreground transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <p className="text-sm text-foreground/80 leading-relaxed pb-4">{a}</p>
      )}
    </div>
  );
}

export default function FAQPage() {
  return (
    <div className="min-h-screen bg-background px-4 py-8 max-w-2xl mx-auto">
      <Link to="/dashboard/profile" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground mb-6">
        <ArrowLeft className="w-4 h-4" /> Back
      </Link>

      <div className="mb-6">
        <h1 className="font-display text-2xl font-bold">Frequently Asked Questions</h1>
        <p className="text-sm text-muted-foreground mt-1">Common questions about Grace Flare, AI features, and your data.</p>
      </div>

      <div className="rounded-xl border border-border bg-card px-4">
        {FAQS.map((item) => (
          <FAQItem key={item.q} q={item.q} a={item.a} />
        ))}
      </div>

      <p className="text-xs text-muted-foreground mt-6 text-center">
        Still have questions?{" "}
        <a href="mailto:support@graceflare.com" className="text-primary underline">Contact us</a>
        {" · "}
        <Link to="/privacy" className="text-primary underline">Privacy Policy</Link>
        {" · "}
        <Link to="/terms" className="text-primary underline">Terms of Service</Link>
      </p>
    </div>
  );
}
