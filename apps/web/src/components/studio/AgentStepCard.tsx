import {
  CheckCircle2,
  ChevronDown,
  CircleSlash,
  Clock,
  Loader2,
  Wrench,
  XCircle,
} from "lucide-react";
import type { Citation } from "@/lib/contracts/plan";
import { STEP_LABELS, type RunStep, type StepStatus } from "@/lib/contracts/run";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { formatDuration } from "@/lib/utils";
import { CitationList } from "./CitationList";
import { ValidationLayers } from "./ValidationLayers";

const STATUS_UI: Record<StepStatus, { Icon: typeof Clock; label: string; className: string }> = {
  running: { Icon: Loader2, label: "In progress", className: "animate-spin text-accent" },
  succeeded: { Icon: CheckCircle2, label: "Done", className: "text-success" },
  failed: { Icon: XCircle, label: "Failed", className: "text-danger" },
  skipped: { Icon: CircleSlash, label: "Skipped", className: "text-muted-foreground" },
  waiting: { Icon: Clock, label: "Waiting", className: "text-warning" },
};

interface Props {
  step: RunStep;
  citations?: Citation[];
}

/** Tool-status card: one agent step in the trace (status, duration, tool calls, validation). */
export function AgentStepCard({ step, citations }: Props) {
  const ui = STATUS_UI[step.status];
  return (
    <Card data-testid={`step-${step.name}`} data-status={step.status}>
      <CardHeader>
        <ui.Icon aria-hidden className={`size-4 ${ui.className}`} />
        <span className="text-sm font-medium">{STEP_LABELS[step.name]}</span>
        {step.attempt > 1 && <Badge>Revision {step.attempt - 1}</Badge>}
        <span className="text-xs text-muted-foreground">{step.agent}</span>
        <span className="sr-only">Status: {ui.label}</span>
        <span className="ml-auto text-xs text-muted-foreground tabular-nums">
          {formatDuration(step.durationMs)}
        </span>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {step.error && (
          <p role="note" className="rounded-md bg-danger-soft px-2 py-1 text-xs text-danger">
            {step.error}
          </p>
        )}
        {step.toolCalls.length > 0 && <ToolCalls step={step} />}
        {step.validation.length > 0 && <ValidationLayers layers={step.validation} />}
        {citations && citations.length > 0 && <CitationList citations={citations} />}
        <TraceDetails step={step} />
      </CardContent>
    </Card>
  );
}

function ToolCalls({ step }: { step: RunStep }) {
  return (
    <ul className="flex flex-wrap gap-1" aria-label="Tool calls">
      {step.toolCalls.map((t, i) => (
        <li key={i}>
          <Badge variant={t.permission === "write" ? "warning" : "default"}>
            <Wrench aria-hidden /> {t.tool} ({t.permission}) · {t.outputSummary} · {t.durationMs} ms
          </Badge>
        </li>
      ))}
    </ul>
  );
}

function TraceDetails({ step }: { step: RunStep }) {
  return (
    <Collapsible>
      <CollapsibleTrigger className="group flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
        <ChevronDown
          aria-hidden
          className="size-3 transition-transform group-data-[state=open]:rotate-180"
        />
        Trace (input / output JSON)
      </CollapsibleTrigger>
      <CollapsibleContent>
        <pre className="mt-1 max-h-64 overflow-auto rounded-md bg-muted p-2 text-[11px] leading-snug">
          {JSON.stringify({ input: step.input, output: step.output }, null, 2)}
        </pre>
      </CollapsibleContent>
    </Collapsible>
  );
}
