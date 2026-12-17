import * as React from "react";
import { cn } from "@/lib/utils";

// Deliberately a styled native <select> rather than Radix Select: native
// selects get platform keyboard + screen-reader behaviour and mobile pickers
// for free, which matters more here than custom option rendering.
export function NativeSelect({
  className,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn(
        "h-8 rounded-lg border border-border bg-background px-2 text-xs text-foreground disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
}
