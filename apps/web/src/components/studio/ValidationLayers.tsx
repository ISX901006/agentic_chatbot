import type { ValidationLayerResult } from "@/lib/contracts/run";
import { Badge, type BadgeProps } from "@/components/ui/badge";

const VARIANT: Record<ValidationLayerResult["status"], BadgeProps["variant"]> = {
  pass: "success",
  fail: "danger",
  warn: "warning",
  skipped: "default",
  pending: "accent",
};

/** The five validation layers, each with its outcome and reasons. */
export function ValidationLayers({ layers }: { layers: ValidationLayerResult[] }) {
  return (
    <ol aria-label="Validation layers" className="flex flex-col gap-1">
      {layers.map((l) => (
        <li key={l.layer} className="flex flex-wrap items-start gap-2 text-xs">
          <Badge variant={VARIANT[l.status]}>
            L{l.layer} {l.name}: {l.status}
          </Badge>
          {l.details.length > 0 && (
            <span className="text-muted-foreground">{l.details.join("; ")}</span>
          )}
        </li>
      ))}
    </ol>
  );
}
