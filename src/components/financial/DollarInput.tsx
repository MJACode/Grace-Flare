import * as React from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/** A dollar amount field with a "$" that stays put while typing. */
export const DollarInput = React.forwardRef<HTMLInputElement, React.ComponentProps<"input">>(
  ({ className, ...props }, ref) => (
    <div className="relative">
      <span
        aria-hidden
        className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-base md:text-sm text-muted-foreground"
      >
        $
      </span>
      <Input ref={ref} inputMode="decimal" className={cn("pl-7", className)} {...props} />
    </div>
  ),
);
DollarInput.displayName = "DollarInput";
