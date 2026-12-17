import {
  CheckCircle2,
  CircleAlert,
  CircleSlash,
  Clock,
  Loader2,
  Send,
  XCircle,
} from "lucide-react";
import type { RunStatus } from "@/lib/contracts/campaign";
import { Badge, type BadgeProps } from "@/components/ui/badge";

const MAP: Record<
  RunStatus,
  { label: string; variant: BadgeProps["variant"]; Icon: typeof Clock }
> = {
  queued: { label: "Queued", variant: "default", Icon: Clock },
  running: { label: "Running", variant: "accent", Icon: Loader2 },
  awaiting_approval: { label: "Awaiting approval", variant: "warning", Icon: Clock },
  escalated: { label: "Needs review", variant: "danger", Icon: CircleAlert },
  published: { label: "Published (simulated)", variant: "success", Icon: Send },
  rejected: { label: "Rejected", variant: "default", Icon: XCircle },
  failed: { label: "Failed", variant: "danger", Icon: XCircle },
  cancelled: { label: "Stopped", variant: "default", Icon: CircleSlash },
};

/** Run status with icon + text label (never colour alone). */
export function StatusBadge({ status }: { status: RunStatus }) {
  const { label, variant, Icon } = MAP[status];
  return (
    <Badge variant={variant}>
      <Icon aria-hidden className={status === "running" ? "animate-spin" : undefined} />
      {label}
    </Badge>
  );
}

export function ModeBadge({ mode, model }: { mode: "openai" | "demo"; model?: string | null }) {
  if (mode === "demo") {
    return (
      <Badge
        variant="warning"
        title="No OpenAI key configured: deterministic mock agents, BM25-only retrieval."
      >
        <CheckCircle2 aria-hidden /> Demo Mode
      </Badge>
    );
  }
  return <Badge variant="accent">Live model{model ? `: ${model}` : ""}</Badge>;
}
