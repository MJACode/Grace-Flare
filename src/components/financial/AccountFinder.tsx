import { useState } from "react";
import { ArrowLeft, ChevronRight } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import type { CitizenSsn, FinderGoal } from "@/lib/accountFinder";
import type { FinderAnswers } from "@/hooks/useFinanceAccounts";

const QUESTION_COUNT = 4;

interface Draft {
  goal?: FinderGoal;
  controlOk?: boolean | null;
  citizenSsn?: CitizenSsn;
}

interface AccountFinderProps {
  childName: string;
  isExpected: boolean;
  onComplete: (answers: FinderAnswers) => void;
  /** Present when there are earlier answers to go back to. */
  onCancel?: () => void;
}

/** The four tap-only finder questions. Mount with `key={childId}` so a draft never carries across children. */
export function AccountFinder({ childName, isExpected, onComplete, onCancel }: AccountFinderProps) {
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<Draft>({});

  const next = (patch: Draft) => {
    setDraft((d) => ({ ...d, ...patch }));
    setStep((s) => s + 1);
  };

  const finish = (familyContributes: boolean) => {
    if (!draft.goal || draft.controlOk === undefined || !draft.citizenSsn) return;
    onComplete({ goal: draft.goal, controlOk: draft.controlOk, citizenSsn: draft.citizenSsn, familyContributes });
  };

  const questions = [
    <Question
      key="goal"
      prompt="What's the money for?"
      options={[
        { key: "education", label: "Education", onSelect: () => next({ goal: "education" }) },
        { key: "anything", label: "Anything", onSelect: () => next({ goal: "anything" }) },
        { key: "not_sure", label: "Not sure yet", onSelect: () => next({ goal: "not_sure" }) },
      ]}
    />,
    <Question
      key="control"
      prompt={`Is it OK if ${childName} controls the money at 18 to 21?`}
      hint="Some accounts become your child's at that age. Others stay yours."
      options={[
        { key: "yes", label: "Yes", onSelect: () => next({ controlOk: true }) },
        { key: "no", label: "I'd rather keep control", onSelect: () => next({ controlOk: false }) },
        { key: "not_sure", label: "Not sure", onSelect: () => next({ controlOk: null }) },
      ]}
    />,
    <Question
      key="citizen"
      prompt={`${isExpected ? "Will" : "Is"} ${childName} ${isExpected ? "be " : ""}a U.S. citizen with a Social Security number?`}
      hint="We don't ask for the number, and this answer stays on this phone."
      options={[
        { key: "yes", label: "Yes", onSelect: () => next({ citizenSsn: "yes" }) },
        isExpected
          ? { key: "no", label: "No", onSelect: () => next({ citizenSsn: "no" }) }
          : // A newborn still waiting on an SSN is the main eligible group, so
            // "Not yet" keeps the Trump Account in place.
            { key: "not_yet", label: "Not yet", onSelect: () => next({ citizenSsn: "not_sure" }) },
        { key: "not_sure", label: "Not sure", onSelect: () => next({ citizenSsn: "not_sure" }) },
      ]}
    />,
    <Question
      key="family"
      prompt="Will family chip in?"
      options={[
        { key: "yes", label: "Yes", onSelect: () => finish(true) },
        { key: "no", label: "No", onSelect: () => finish(false) },
      ]}
    />,
  ];

  return (
    <Card className="border-0 bg-finance-bg">
      <CardContent className="p-4 space-y-3">
        <div>
          <h3 className="font-display font-bold text-lg">Find accounts to look into</h3>
          <p className="text-xs text-muted-foreground">
            Question {step + 1} of {QUESTION_COUNT}
          </p>
        </div>

        {questions[step]}

        <div className="flex flex-wrap gap-x-2">
          {step > 0 && (
            <Button variant="ghost" className="touch-target -ml-2" onClick={() => setStep((s) => s - 1)}>
              <ArrowLeft /> Back
            </Button>
          )}
          {onCancel && (
            <Button variant="ghost" className="touch-target -ml-2" onClick={onCancel}>
              Keep my last answers
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function Question({
  prompt,
  hint,
  options,
}: {
  prompt: string;
  hint?: string;
  options: { key: string; label: string; onSelect: () => void }[];
}) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-semibold mb-2">{prompt}</legend>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      {options.map((opt) => (
        <button
          key={opt.key}
          type="button"
          onClick={opt.onSelect}
          className="w-full flex items-center justify-between gap-2 rounded-xl border border-border bg-card px-4 text-left text-sm font-semibold touch-target hover:bg-muted transition-colors"
        >
          {opt.label}
          <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
        </button>
      ))}
    </fieldset>
  );
}
