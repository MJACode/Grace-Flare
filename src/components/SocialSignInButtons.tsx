import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  isSocialProviderAvailable,
  SOCIAL_PROVIDER_LABEL,
  type SocialProvider,
} from "@/lib/socialAuth";

interface SocialSignInButtonsProps {
  disabled: boolean;
  pending: SocialProvider | null;
  onSelect: (provider: SocialProvider) => void;
}

// Apple first and styled identically to Google: App Store guideline 4.8 / HIG.
const PROVIDERS: SocialProvider[] = ["apple", "google"];

export function SocialSignInButtons({ disabled, pending, onSelect }: SocialSignInButtonsProps) {
  const providers = PROVIDERS.filter(isSocialProviderAvailable);

  return (
    <div className="space-y-3">
      {providers.map((provider) => (
        <Button
          key={provider}
          type="button"
          variant="outline"
          size="lg"
          className="w-full min-h-[48px] px-4 font-semibold"
          disabled={disabled || pending !== null}
          onClick={() => onSelect(provider)}
        >
          {pending === provider ? (
            <Loader2 className="animate-spin" aria-hidden="true" />
          ) : provider === "apple" ? (
            <AppleLogo />
          ) : (
            <GoogleLogo />
          )}
          Continue with {SOCIAL_PROVIDER_LABEL[provider]}
        </Button>
      ))}
    </div>
  );
}

export function OrDivider() {
  return (
    <div className="flex items-center gap-3 text-xs font-semibold text-muted-foreground" role="separator">
      <span className="h-px flex-1 bg-border" />
      or
      <span className="h-px flex-1 bg-border" />
    </div>
  );
}

function AppleLogo() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M16.37 12.73c-.02-2.3 1.88-3.4 1.96-3.46-1.07-1.56-2.73-1.77-3.32-1.8-1.41-.14-2.76.83-3.47.83-.72 0-1.82-.81-2.99-.79-1.54.02-2.96.9-3.75 2.27-1.6 2.78-.41 6.89 1.15 9.14.76 1.1 1.67 2.34 2.86 2.3 1.15-.05 1.58-.74 2.97-.74 1.38 0 1.77.74 2.98.72 1.23-.02 2.01-1.12 2.76-2.23.87-1.28 1.23-2.51 1.25-2.58-.03-.01-2.39-.92-2.4-3.66ZM14.1 5.98c.63-.77 1.06-1.83.94-2.89-.91.04-2.01.61-2.66 1.37-.58.67-1.09 1.75-.96 2.79 1.02.08 2.05-.52 2.68-1.27Z" />
    </svg>
  );
}

// Google's mandated multicolour "G" mark: the one permitted exception to the no-hex brand rule.
function GoogleLogo() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M23.52 12.27c0-.85-.08-1.67-.22-2.45H12v4.64h6.46a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.58-5.17 3.58-8.81Z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.96-1.07 7.94-2.9l-3.88-3.02c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.71-4.95H1.28v3.11A12 12 0 0 0 12 24Z" />
      <path fill="#FBBC05" d="M5.29 14.28A7.2 7.2 0 0 1 4.91 12c0-.79.14-1.56.38-2.28V6.61H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.39l4.01-3.11Z" />
      <path fill="#EA4335" d="M12 4.77c1.76 0 3.34.6 4.58 1.79l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.61l4.01 3.11C6.23 6.88 8.88 4.77 12 4.77Z" />
    </svg>
  );
}
