"use client";

import { useState } from "react";
import { Check, RefreshCw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { RefineForm } from "./RefineForm";

export interface ApprovalPanelProps {
  escalated: boolean;
  canApprove: boolean;
  busy: boolean;
  onApprove: () => void;
  onReject: (reason: string) => void;
  onRefine: (instruction: string) => void;
  onRegenerate: () => void;
}

const MIN_REASON = 5;

/** Human approval gate (Responsible AI: human by design). Reject requires a reason. */
export function ApprovalPanel(props: ApprovalPanelProps) {
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  const submitReject = () => {
    if (reason.trim().length < MIN_REASON)
      return setError(`Please give a reason (min ${MIN_REASON} characters).`);
    props.onReject(reason.trim());
  };

  return (
    <Card className="border-accent/40" data-testid="approval-panel">
      <CardHeader>
        <h3 className="text-sm font-semibold">Human approval required</h3>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 text-sm">
        <p className="text-muted-foreground">
          {props.escalated
            ? "Some drafts fail hard checks, so approval is blocked. Edit the copy or refine it to fix the findings, reject with a reason, or regenerate."
            : "AI drafted these variants; you decide. Approving issues a one-time approval token and runs the simulated publish."}
        </p>
        {rejecting ? (
          <RejectForm
            reason={reason}
            error={error}
            busy={props.busy}
            onChange={(v) => {
              setReason(v);
              setError(null);
            }}
            onSubmit={submitReject}
            onCancel={() => setRejecting(false)}
          />
        ) : (
          <div className="flex flex-wrap gap-2">
            <Button
              onClick={props.onApprove}
              disabled={props.busy || !props.canApprove || props.escalated}
            >
              <Check aria-hidden /> Approve and publish (simulated)
            </Button>
            <Button variant="outline" onClick={() => setRejecting(true)} disabled={props.busy}>
              <X aria-hidden /> Reject
            </Button>
            <Button variant="ghost" onClick={props.onRegenerate} disabled={props.busy}>
              <RefreshCw aria-hidden /> Regenerate
            </Button>
          </div>
        )}
        {!rejecting && <RefineForm busy={props.busy} onRefine={props.onRefine} />}
      </CardContent>
    </Card>
  );
}

interface RejectFormProps {
  reason: string;
  error: string | null;
  busy: boolean;
  onChange: (v: string) => void;
  onSubmit: () => void;
  onCancel: () => void;
}

function RejectForm({ reason, error, busy, onChange, onSubmit, onCancel }: RejectFormProps) {
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      <Label htmlFor="reject-reason">
        Reason for rejection (required, written to the audit log)
      </Label>
      <Textarea
        id="reject-reason"
        rows={2}
        value={reason}
        maxLength={500}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? "reject-error" : undefined}
      />
      {error && (
        <p id="reject-error" role="alert" className="text-xs text-danger">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="submit" variant="danger" disabled={busy}>
          Confirm rejection
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
