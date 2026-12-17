"use client";

import { useState } from "react";
import { Save, X } from "lucide-react";
import type { ChannelCopy } from "@/lib/contracts/copy";
import {
  applyDraft,
  draftError,
  draftFromCopy,
  EDIT_TEXT_LABEL,
  isDraftChanged,
} from "@/features/campaign-chat/variant-edit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

export interface VariantEditorProps {
  variantId: string;
  copy: ChannelCopy;
  saving: boolean;
  onSave: (copy: ChannelCopy) => Promise<boolean>;
  onClose: () => void;
}

/** Inline reviewer editor. Save stores a new version that the server re-checks;
 * Cancel discards the draft. */
export function VariantEditor({ variantId, copy, saving, onSave, onClose }: VariantEditorProps) {
  const [draft, setDraft] = useState(() => draftFromCopy(copy));
  const [error, setError] = useState<string | null>(null);
  const id = (field: string) => `edit-${variantId}-${field}`;

  const submit = async () => {
    const problem = draftError(draft);
    if (problem) return setError(problem);
    if (!isDraftChanged(copy, draft)) return onClose();
    if (await onSave(applyDraft(copy, draft))) onClose();
  };

  return (
    <form
      aria-label={`Edit ${copy.channel} copy`}
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      {draft.subject !== null && (
        <>
          <Label htmlFor={id("subject")}>Subject line</Label>
          <Input
            id={id("subject")}
            value={draft.subject}
            onChange={(e) => {
              setDraft({ ...draft, subject: e.target.value });
              setError(null);
            }}
          />
        </>
      )}
      <Label htmlFor={id("text")}>{EDIT_TEXT_LABEL[copy.channel]}</Label>
      <Textarea
        id={id("text")}
        rows={copy.channel === "push" ? 3 : 8}
        className="resize-y"
        value={draft.text}
        aria-invalid={error ? true : undefined}
        aria-describedby={id("help")}
        onChange={(e) => {
          setDraft({ ...draft, text: e.target.value });
          setError(null);
        }}
      />
      <p
        id={id("help")}
        className={error ? "text-xs text-danger" : "text-xs text-muted-foreground"}
        role={error ? "alert" : undefined}
      >
        {error ??
          "Saving re-runs grounding, fact, banned-claim, channel and length checks, and resets approval."}
      </p>
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={saving}>
          <Save aria-hidden /> {saving ? "Saving..." : "Save"}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onClose} disabled={saving}>
          <X aria-hidden /> Cancel
        </Button>
      </div>
    </form>
  );
}
