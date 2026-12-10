import { useNavigate } from "react-router-dom";
import { Drawer, DrawerContent, DrawerTitle } from "@/components/ui/drawer";
import { Button } from "@/components/ui/button";
import { Sparkles, Activity, Users, BarChart3, Stethoscope } from "lucide-react";
import { type PremiumFeature, PREMIUM_FEATURES, FLARE_PLUS_EARLY_ACCESS, FEATURE_HOOK } from "@/hooks/usePremium";

interface UpgradeSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Which feature triggered the sheet — used to lead with relevant copy. */
  feature?: PremiumFeature;
}

const PERKS = [
  { i: Sparkles, t: "Nap & feed predictions" },
  { i: Stethoscope, t: "AI visit prep for every checkup" },
  { i: Activity, t: "Cry clues" },
  { i: BarChart3, t: "Growth analytics + PDF exports" },
  { i: Users, t: "Add 3 more caregivers, synced live" },
];

export function UpgradeSheet({ open, onOpenChange, feature = "predictions" }: UpgradeSheetProps) {
  const navigate = useNavigate();
  const hook = FEATURE_HOOK[feature];

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent>
        <div className="px-5 pt-2 pb-8 max-w-lg mx-auto">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-foreground text-warning label-caps font-bold mb-3">
            <Sparkles className="w-3 h-3" strokeWidth={2.5} />
            Flare+
          </div>

          <DrawerTitle className="font-display text-2xl font-bold leading-tight">
            {hook.headline}
          </DrawerTitle>
          <p className="text-sm text-muted-foreground mt-2 leading-relaxed">
            {hook.sub}
          </p>

          <ul className="mt-5 space-y-2.5">
            {PERKS.map(({ i: Icon, t }) => (
              <li key={t} className="flex items-center gap-3">
                <div className="w-7 h-7 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                  <Icon className="w-3.5 h-3.5 text-primary" />
                </div>
                <span className="text-sm">{t}</span>
              </li>
            ))}
          </ul>

          <Button
            size="lg"
            className="w-full mt-6 rounded-2xl text-base font-bold h-14"
            onClick={() => {
              onOpenChange(false);
              navigate("/upgrade", { state: { feature } });
            }}
          >
            {FLARE_PLUS_EARLY_ACCESS ? "See Flare+" : "Try Flare+ free for 7 days"}
          </Button>
          {FLARE_PLUS_EARLY_ACCESS ? (
            <p className="text-center text-xs text-muted-foreground mt-3">
              Free during early access · {PREMIUM_FEATURES[feature]} included
            </p>
          ) : (
            <>
              <p className="text-center text-xs text-muted-foreground mt-3">
                No charge today · {PREMIUM_FEATURES[feature]} included
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                After 7 days, $9.99/month or $59.99/year, renewing automatically until you cancel. Cancel before the trial ends and you won't be charged.
              </p>
            </>
          )}
        </div>
      </DrawerContent>
    </Drawer>
  );
}
