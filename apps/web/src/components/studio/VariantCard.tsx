"use client";

import { useState } from "react";
import { AlertTriangle, Pencil, ShieldCheck, ShieldX, Sparkles, UserPen } from "lucide-react";
import { CHANNEL_LABELS } from "@/lib/contracts/campaign";
import type { ChannelCopy } from "@/lib/contracts/copy";
import { judgeAverage, type Citation, type JudgeScore } from "@/lib/contracts/plan";
import type { Variant } from "@/lib/contracts/run";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { ChannelPreview } from "./ChannelPreview";
import { CitationList } from "./CitationList";
import { ValidationLayers } from "./ValidationLayers";
import { VariantEditor } from "./VariantEditor";

export interface VariantCardProps {
  variant: Variant;
  citations: Citation[];
  /** True while the run waits at the human gate: the copy can be edited. */
  editable?: boolean;
  saving?: boolean;
  onSave?: (variantId: string, copy: ChannelCopy) => Promise<boolean>;
}

/** One channel variant: preview, compliance verdict, judge scores, cited claims, violations. */
export function VariantCard({ variant, citations, editable, saving, onSave }: VariantCardProps) {
  const [editing, setEditing] = useState(false);
  const cited = citations.filter((c) =>
    variant.claims.some((cl) => cl.citations.includes(c.chunkId)),
  );
  const canEdit = Boolean(editable && onSave);
  return (
    // 2px near-black frame so each copy block stands out from the agent stream;
    // fixed (not status-coloured) so it stays visible in every approval state.
    <Card
      data-testid={`variant-${variant.channel}`}
      className="rounded-xl border-2 border-neutral-900"
    >
      <CardHeader className="flex-wrap">
        <h3 className="text-sm font-semibold">{CHANNEL_LABELS[variant.channel]}</h3>
        <OriginBadge variant={variant} />
        {variant.revision > 1 && <Badge>Revision {variant.revision - 1}</Badge>}
        <ComplianceBadge variant={variant} />
        {canEdit && !editing && (
          <Button
            size="sm"
            variant="outline"
            className="ml-auto"
            onClick={() => setEditing(true)}
            aria-label={`Edit ${CHANNEL_LABELS[variant.channel]} copy`}
          >
            <Pencil aria-hidden /> Edit
          </Button>
        )}
      </CardHeader>
      <CardContent className="grid items-start gap-4 md:grid-cols-2">
        {editing && onSave ? (
          <VariantEditor
            variantId={variant.id}
            copy={variant.copy}
            saving={Boolean(saving)}
            onSave={(copy) => onSave(variant.id, copy)}
            onClose={() => setEditing(false)}
          />
        ) : (
          <ChannelPreview copy={variant.copy} />
        )}
        <div className="flex flex-col gap-3 text-sm">
          {variant.judge && <JudgeScores judge={variant.judge} />}
          <ClaimList variant={variant} />
          {variant.violations.length > 0 && <Violations variant={variant} />}
          <ValidationLayers layers={variant.validation} />
          {cited.length > 0 && <CitationList citations={cited} />}
        </div>
      </CardContent>
    </Card>
  );
}

function OriginBadge({ variant }: { variant: Variant }) {
  if (variant.editedBy)
    return (
      <Badge variant="warning" title={variant.editedAt ?? undefined}>
        <UserPen aria-hidden /> Edited by reviewer
      </Badge>
    );
  return (
    <Badge variant="accent">
      <Sparkles aria-hidden /> AI-generated draft
    </Badge>
  );
}

export function ComplianceBadge({
  variant,
}: {
  variant: Pick<Variant, "status" | "complianceScore" | "violations">;
}) {
  const hard = variant.violations.some((v) => v.severity === "hard");
  if (hard || variant.status === "failed") {
    return (
      <Badge variant="danger">
        <ShieldX aria-hidden /> Compliance: failed ({variant.complianceScore}/100)
      </Badge>
    );
  }
  return (
    <Badge variant="success">
      <ShieldCheck aria-hidden /> Compliance: passed ({variant.complianceScore}/100)
    </Badge>
  );
}

function JudgeScores({ judge }: { judge: JudgeScore }) {
  return (
    <section aria-label="Judge rubric scores">
      <p className="text-xs font-semibold text-muted-foreground">
        Judge rubric (1-5), average {judgeAverage(judge)}
      </p>
      <dl className="mt-1 grid grid-cols-3 gap-2 text-xs">
        {(["brandVoice", "audienceFit", "clarity"] as const).map((k) => (
          <div key={k} className="rounded-md bg-muted px-2 py-1">
            <dt className="text-muted-foreground">
              {k === "brandVoice"
                ? "Brand voice"
                : k === "audienceFit"
                  ? "Audience fit"
                  : "Clarity"}
            </dt>
            <dd className="font-semibold tabular-nums">{judge[k]}/5</dd>
          </div>
        ))}
      </dl>
      <ul className="mt-1 list-disc pl-4 text-xs text-muted-foreground">
        {judge.reasons.map((r, i) => (
          <li key={i}>{r}</li>
        ))}
      </ul>
    </section>
  );
}

function ClaimList({ variant }: { variant: Variant }) {
  if (variant.claims.length === 0)
    return <p className="text-xs text-muted-foreground">No factual claims.</p>;
  return (
    <section aria-label="Factual claims and citations">
      <p className="text-xs font-semibold text-muted-foreground">Factual claims</p>
      <ul className="mt-1 flex flex-col gap-1 text-xs">
        {variant.claims.map((c, i) => (
          <li key={i}>
            &ldquo;{c.text}&rdquo;{" "}
            {c.citations.map((id) => (
              <code key={id} className="mr-1 rounded bg-accent-soft px-1 text-[11px] text-accent">
                {id}
              </code>
            ))}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Violations({ variant }: { variant: Variant }) {
  return (
    <section aria-label="Policy findings">
      <p className="text-xs font-semibold text-muted-foreground">Guardian findings</p>
      <ul className="mt-1 flex flex-col gap-1 text-xs">
        {variant.violations.map((v, i) => (
          <li key={i} className={v.severity === "hard" ? "text-danger" : "text-warning"}>
            <AlertTriangle aria-hidden className="mr-1 inline size-3" />
            <strong>{v.severity === "hard" ? "Hard" : "Soft"}</strong> [{v.rule}] {v.message}
          </li>
        ))}
      </ul>
    </section>
  );
}
