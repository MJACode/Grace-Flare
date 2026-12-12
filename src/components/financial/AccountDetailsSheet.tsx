import { useEffect, useState } from "react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { AccountKey } from "@/lib/accountOptions";
import type { AccountDetails } from "@/hooks/useFinanceAccounts";
import { describedBy, focusField } from "@/components/financial/formErrors";

// Mirror the child_account_status CHECKs (20261210120000) so the form can
// explain a problem before the save round-trip.
const GIFT_CODE_RE = /^[A-Za-z0-9-]{4,40}$/;
const URL_RE = /^https:\/\/\S+$/;

function validateDetails(
  input: { planName: string; giftCode: string; contributionUrl: string },
  accountKey: AccountKey,
): { details: AccountDetails; errors: Partial<Record<keyof AccountDetails, string>> } {
  const planName = input.planName.trim();
  const giftCode = accountKey === "529" ? input.giftCode.trim() : "";
  const contributionUrl = input.contributionUrl.trim();
  const errors: Partial<Record<keyof AccountDetails, string>> = {};
  if (planName.length > 60) errors.planName = "Keep the plan name to 60 characters.";
  if (giftCode && !GIFT_CODE_RE.test(giftCode)) errors.giftCode = "A gift code is 4 to 40 letters, numbers or dashes.";
  if (contributionUrl && (!URL_RE.test(contributionUrl) || contributionUrl.length > 500)) {
    errors.contributionUrl = "Paste the full link, starting with https://";
  }
  return {
    details: { planName: planName || null, giftCode: giftCode || null, contributionUrl: contributionUrl || null },
    errors,
  };
}

const FIELDS: { key: keyof AccountDetails; id: string; summary: string }[] = [
  { key: "planName", id: "account-plan-name", summary: "Check the plan name to save." },
  { key: "giftCode", id: "account-gift-code", summary: "Check the gift code to save." },
  { key: "contributionUrl", id: "account-contribution-url", summary: "Check the contribution link to save." },
];

interface AccountDetailsSheetProps {
  accountKey: AccountKey | null;
  accountName: string;
  initial: AccountDetails | undefined;
  saving: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (details: AccountDetails) => void;
}

export function AccountDetailsSheet({ accountKey, accountName, initial, saving, onOpenChange, onSave }: AccountDetailsSheetProps) {
  const open = accountKey !== null;
  const [planName, setPlanName] = useState("");
  const [giftCode, setGiftCode] = useState("");
  const [contributionUrl, setContributionUrl] = useState("");
  const [showErrors, setShowErrors] = useState(false);

  // Prefill each time the sheet opens for an account, from what's saved now.
  useEffect(() => {
    if (!open) return;
    setPlanName(initial?.planName ?? "");
    setGiftCode(initial?.giftCode ?? "");
    setContributionUrl(initial?.contributionUrl ?? "");
    setShowErrors(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only on open / account change
  }, [open, accountKey]);

  if (!accountKey) return null;
  const { details, errors } = validateDetails({ planName, giftCode, contributionUrl }, accountKey);
  const err = (k: keyof AccountDetails) => (showErrors ? errors[k] : undefined);

  const firstProblem = FIELDS.find((f) => errors[f.key]) ?? null;

  const handleSave = () => {
    if (firstProblem) {
      setShowErrors(true);
      focusField(firstProblem.id);
      return;
    }
    onSave(details);
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="rounded-t-2xl max-h-[90vh] overflow-y-auto">
        <SheetHeader className="text-left">
          <SheetTitle className="font-display">Want family to give to it?</SheetTitle>
          <SheetDescription>
            Optional. Save your {accountName} details so they're here when family asks how to give. You can change
            them any time.
          </SheetDescription>
        </SheetHeader>

        <div className="mt-5 space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="account-plan-name">Plan name</Label>
            <Input
              id="account-plan-name"
              value={planName}
              maxLength={60}
              placeholder={accountKey === "529" ? "Like NY 529 Direct Plan" : "Like the bank or firm's name"}
              onChange={(e) => setPlanName(e.target.value)}
              aria-invalid={!!err("planName")}
              aria-describedby={describedBy(err("planName") && "account-plan-name-error")}
            />
            {err("planName") && <p id="account-plan-name-error" className="text-sm text-destructive">{err("planName")}</p>}
          </div>

          {accountKey === "529" && (
            <div className="space-y-1.5">
              <Label htmlFor="account-gift-code">Gift code</Label>
              <Input
                id="account-gift-code"
                value={giftCode}
                maxLength={40}
                autoCapitalize="none"
                autoCorrect="off"
                placeholder="From your plan, for example Ugift"
                onChange={(e) => setGiftCode(e.target.value)}
                aria-invalid={!!err("giftCode")}
                aria-describedby={describedBy(err("giftCode") && "account-gift-code-error")}
              />
              {err("giftCode") && <p id="account-gift-code-error" className="text-sm text-destructive">{err("giftCode")}</p>}
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="account-contribution-url">Contribution link</Label>
            <Input
              id="account-contribution-url"
              type="url"
              inputMode="url"
              value={contributionUrl}
              maxLength={500}
              autoCapitalize="none"
              autoCorrect="off"
              placeholder="https://"
              onChange={(e) => setContributionUrl(e.target.value)}
              aria-invalid={!!err("contributionUrl")}
              aria-describedby={describedBy("account-contribution-url-hint", err("contributionUrl") && "account-contribution-url-error")}
            />
            <p id="account-contribution-url-hint" className="text-xs text-muted-foreground">
              The page on your plan's site where money can be added.
            </p>
            {err("contributionUrl") && (
              <p id="account-contribution-url-error" className="text-sm text-destructive">{err("contributionUrl")}</p>
            )}
          </div>

          {showErrors && firstProblem && <p role="alert" className="text-sm text-destructive">{firstProblem.summary}</p>}
          <div className="grid grid-cols-2 gap-2">
            <Button variant="ghost" className="touch-target" onClick={() => onOpenChange(false)}>
              Skip
            </Button>
            <Button className="touch-target" onClick={handleSave} disabled={saving}>
              {saving ? "Saving…" : "Save"}
            </Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
