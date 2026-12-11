// "More" — secondary navigation surfaced from the bottom tab bar.
// Lists everything that doesn't have a dedicated bar tab, in labelled groups.
// The record surfaces (Future Fund, Medical, Early Intervention, New baby
// checklist) each get their own line item here rather than sitting behind a
// tab bar inside Records.
//
// "What Grace Flare remembers" is deliberately NOT here — it's a settings
// surface, reached from Profile and from the AI surfaces that use it.

import { Link } from "react-router-dom";
import { Activity, BarChart3, Bot, Brain, ChevronRight, ClipboardList, DollarSign, Ear, FileText, Pill, Scale, Sparkles, Stethoscope, TrendingUp, User } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { usePremium } from "@/hooks/usePremium";
import { useChildren } from "@/hooks/useChildren";
import { useCurrentRoleQuery } from "@/hooks/useCurrentRole";

type ToolGroup = "Records" | "Growth & development" | "Insights" | "Account";

const GROUP_ORDER: ToolGroup[] = ["Records", "Growth & development", "Insights", "Account"];

interface ToolItem {
  label: string;
  description: string;
  icon: typeof FileText;
  path: string;
  colorClass: string;
  iconClass: string;
  premium?: boolean;
  parentsOnly?: boolean;
  group: ToolGroup;
}

// Within each group the array order is the display order. Baby Future Fund
// leads Records and Vitamins sits last in Growth (product calls, 2026-12-10).
const tools: ToolItem[] = [
  {
    label: "Baby Future Fund",
    description: "Accounts and gifts for your kid",
    icon: DollarSign,
    path: "/dashboard/financial",
    colorClass: "bg-finance/10",
    iconClass: "text-finance",
    parentsOnly: true,
    group: "Records",
  },
  {
    label: "Medical",
    description: "Visits, vaccines, meds, temperature",
    icon: Stethoscope,
    path: "/dashboard/medical",
    colorClass: "bg-primary/10",
    iconClass: "text-primary",
    group: "Records",
  },
  {
    label: "Early Intervention",
    description: "Referrals, providers, eligibility",
    icon: Activity,
    path: "/dashboard/early-intervention",
    colorClass: "bg-primary/10",
    iconClass: "text-primary",
    group: "Records",
  },
  {
    label: "New baby checklist",
    description: "Hospital bag, paperwork, and first-week to-dos",
    icon: ClipboardList,
    path: "/dashboard/new-baby",
    colorClass: "bg-primary/10",
    iconClass: "text-primary",
    group: "Records",
  },
  {
    label: "Growth",
    description: "Weight and height tracking",
    icon: Scale,
    path: "/dashboard/growth",
    colorClass: "bg-primary/10",
    iconClass: "text-primary",
    group: "Growth & development",
  },
  {
    label: "Developmental leaps",
    description: "Understand your baby's growth spurts",
    icon: Brain,
    path: "/dashboard/leaps",
    colorClass: "bg-milestones/10",
    iconClass: "text-milestones",
    group: "Growth & development",
  },
  {
    label: "Vitamins",
    description: "Vitamin D and other daily supplements",
    icon: Pill,
    path: "/dashboard/vitamins",
    colorClass: "bg-feeding/10",
    iconClass: "text-feeding",
    group: "Growth & development",
  },
  {
    label: "Weekly insights",
    description: "Patterns and trends across sleep, feeding, diapers",
    icon: TrendingUp,
    path: "/dashboard/weekly",
    colorClass: "bg-accent/40",
    iconClass: "text-accent-foreground",
    group: "Insights",
  },
  {
    label: "Trends",
    description: "Month-by-month sleep, feeding and diaper charts",
    icon: BarChart3,
    path: "/dashboard/analytics",
    colorClass: "bg-primary/10",
    iconClass: "text-primary",
    group: "Insights",
  },
  {
    label: "Cry insights",
    description: "Hold the phone near baby — get a suggestion in seconds",
    icon: Ear,
    path: "/dashboard/cry-analyzer",
    colorClass: "bg-foreground/10",
    iconClass: "text-foreground",
    premium: true,
    group: "Insights",
  },
  {
    label: "Profile",
    description: "Children, partners, account",
    icon: User,
    path: "/dashboard/profile",
    colorClass: "bg-muted",
    iconClass: "text-foreground",
    group: "Account",
  },
  {
    label: "AI Assistant",
    description: "Connect Claude, ChatGPT or Grok",
    icon: Bot,
    path: "/dashboard/ai-assistant",
    colorClass: "bg-primary/10",
    iconClass: "text-primary",
    premium: true,
    group: "Account",
  },
];

function groupId(group: ToolGroup) {
  return `more-group-${group.toLowerCase().replace(/[^a-z]+/g, "-")}`;
}

export default function MorePage() {
  const { isPremium } = usePremium();
  const { activeChild } = useChildren();
  const { role, isResolved } = useCurrentRoleQuery(activeChild?.id);
  const hideParentsOnly = isResolved && (role === "caregiver" || role === "viewer");
  const visibleTools = hideParentsOnly ? tools.filter((t) => !t.parentsOnly) : tools;
  const groups = GROUP_ORDER.map((group) => ({
    group,
    items: visibleTools.filter((t) => t.group === group),
  })).filter((g) => g.items.length > 0);

  return (
    <div className="space-y-5 pb-24">
      <div>
        <h1 className="font-display text-2xl font-bold">More</h1>
        <p className="text-muted-foreground text-sm mt-1">Records, growth, insights, and your account.</p>
      </div>

      <div className="space-y-6">
        {groups.map(({ group, items }) => (
          <section key={group} aria-labelledby={groupId(group)} className="space-y-2">
            <h2
              id={groupId(group)}
              className="text-xs font-semibold uppercase tracking-wide text-muted-foreground px-1"
            >
              {group}
            </h2>
            {items.map((tool) => {
              const Icon = tool.icon;
              return (
                <Card key={tool.path} className="border-0 bg-card">
                  <CardContent className="p-0">
                    <Link
                      to={tool.path}
                      className="flex items-center gap-3 p-4 active:scale-[0.99] transition-transform touch-target"
                    >
                      <div className={cn("w-11 h-11 rounded-xl flex items-center justify-center shrink-0", tool.colorClass)}>
                        <Icon className={cn("w-5 h-5", tool.iconClass)} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-semibold text-sm flex items-center gap-2">
                          {tool.label}
                          {tool.premium && !isPremium && (
                            <span className="inline-flex items-center gap-1 text-xs font-bold tracking-wider px-1.5 py-0.5 rounded bg-accent text-accent-foreground uppercase">
                              <Sparkles className="w-2.5 h-2.5" strokeWidth={2.5} />
                              Flare+
                            </span>
                          )}
                        </p>
                        <p className="text-xs text-muted-foreground mt-0.5">{tool.description}</p>
                      </div>
                      <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
                    </Link>
                  </CardContent>
                </Card>
              );
            })}
          </section>
        ))}
      </div>
    </div>
  );
}
