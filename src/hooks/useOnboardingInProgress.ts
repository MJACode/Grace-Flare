import { useSyncExternalStore } from "react";

// True while OnboardingWizard is on its post-create steps (6–7): the child row
// exists, so `children.length === 0` no longer says "still onboarding", but the
// wizard must keep the screen until the parent taps its final CTA. In memory
// on purpose: a reload mid step 6/7 lands on the dashboard, and nothing
// persisted can trap a user in the wizard.
let inProgress = false;
const listeners = new Set<() => void>();

export function setOnboardingInProgress(value: boolean) {
  if (inProgress === value) return;
  inProgress = value;
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const getSnapshot = () => inProgress;

export function useOnboardingInProgress(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
