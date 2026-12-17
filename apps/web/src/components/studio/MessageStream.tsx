import { RefreshCw, UserRound } from "lucide-react";
import type { ChannelCopy } from "@/lib/contracts/copy";
import type { RunDetail } from "@/lib/contracts/run";
import type { StreamItem } from "@/features/campaign-chat/stream";
import { Button } from "@/components/ui/button";
import { AgentStepCard } from "./AgentStepCard";
import { ApprovalPanel } from "./ApprovalPanel";
import { AuditLog } from "./AuditLog";
import { EstimateLine, RunSummary } from "./RunSummary";
import { VariantCard } from "./VariantCard";

export interface MessageStreamProps {
  detail: RunDetail;
  items: StreamItem[];
  deciding: boolean;
  savingEdit: boolean;
  onEditVariant: (variantId: string, copy: ChannelCopy) => Promise<boolean>;
  onApprove: () => void;
  onReject: (reason: string) => void;
  onRefine: (instruction: string) => void;
  onRegenerate: () => void;
}

/** Chat stream for one run: brief, agent step cards, variants, approval, summary. */
export function MessageStream(props: MessageStreamProps) {
  const { detail } = props;
  return (
    <ol className="flex flex-col gap-3" aria-label="Agent conversation">
      {props.items.map((item) => (
        <li key={item.key}>
          <StreamItemView item={item} {...props} />
        </li>
      ))}
      {(detail.run.status === "failed" || detail.run.status === "cancelled") && (
        <li>
          <EndedNotice detail={detail} onRegenerate={props.onRegenerate} />
        </li>
      )}
      <li>
        <AuditLog entries={detail.audit} />
      </li>
    </ol>
  );
}

function StreamItemView(props: MessageStreamProps & { item: StreamItem }) {
  const { item, detail, deciding, onApprove, onReject, onRegenerate } = props;
  const citations = detail.evidence?.citations ?? [];
  switch (item.kind) {
    case "brief":
      return <BriefMessage goal={item.goal} detail={detail} />;
    case "step":
      return (
        <AgentStepCard
          step={item.step}
          citations={item.step.name === "research" ? citations : undefined}
        />
      );
    case "variants":
      return (
        <section aria-label="Copy variants" className="flex flex-col gap-3">
          {item.variants.map((v) => (
            <VariantCard
              key={v.id}
              variant={v}
              citations={citations}
              editable={item.editable}
              saving={props.savingEdit}
              onSave={props.onEditVariant}
            />
          ))}
          <EstimateLine detail={detail} />
        </section>
      );
    case "approval":
      return (
        <ApprovalPanel
          escalated={detail.run.status === "escalated"}
          busy={deciding}
          canApprove={item.canApprove}
          onApprove={onApprove}
          onReject={onReject}
          onRefine={props.onRefine}
          onRegenerate={onRegenerate}
        />
      );
    case "summary":
      return <RunSummary detail={detail} />;
  }
}

function BriefMessage({ goal, detail }: { goal: string; detail: RunDetail }) {
  const c = detail.run.controls;
  return (
    <div className="ml-auto flex max-w-[85%] items-start gap-2">
      <div className="rounded-lg bg-accent-soft px-3 py-2 text-sm">
        <p className="whitespace-pre-line">{goal}</p>
        <p className="mt-1 text-xs text-muted-foreground">
          {c.channels.join(", ")} · {c.audience} · {c.tone}
        </p>
      </div>
      <UserRound aria-label="You" className="mt-1 size-5 shrink-0 text-muted-foreground" />
    </div>
  );
}

function EndedNotice({ detail, onRegenerate }: { detail: RunDetail; onRegenerate: () => void }) {
  const failed = detail.run.status === "failed";
  return (
    <div
      role="status"
      className={
        failed
          ? "rounded-lg bg-danger-soft p-3 text-sm text-danger"
          : "rounded-lg bg-muted p-3 text-sm"
      }
    >
      <p>
        {failed
          ? `The run failed: ${detail.run.error ?? "unknown error"}. No copy was fabricated.`
          : "You stopped this run."}
      </p>
      <Button size="sm" variant="outline" className="mt-2" onClick={onRegenerate}>
        <RefreshCw aria-hidden /> Regenerate from the same brief
      </Button>
    </div>
  );
}
