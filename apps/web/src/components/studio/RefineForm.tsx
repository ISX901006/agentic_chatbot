"use client";

import { useState } from "react";
import { Wand2 } from "lucide-react";
import { REFINE_MAX_CHARS, refineInputSchema } from "@/lib/contracts/campaign";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

export interface RefineFormProps {
  busy: boolean;
  onRefine: (instruction: string) => void;
}

/** Follow-up instruction for the Copywriter. Continues the same run; every check
 * re-runs and a new approval is still required before publishing. */
export function RefineForm({ busy, onRefine }: RefineFormProps) {
  const [instruction, setInstruction] = useState("");
  const [error, setError] = useState<string | null>(null);

  const submit = () => {
    const parsed = refineInputSchema.safeParse({ instruction });
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? "Invalid instruction");
    onRefine(parsed.data.instruction);
    setInstruction("");
  };

  return (
    <form
      aria-label="Refine the drafts"
      className="flex flex-col gap-2 border-t border-border pt-3"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <Label htmlFor="refine-instruction">Refine: tell the Copywriter what to change</Label>
      <Textarea
        id="refine-instruction"
        rows={2}
        maxLength={REFINE_MAX_CHARS}
        placeholder="e.g. Make the push warmer and mention the evening commute. Do not include personal data."
        value={instruction}
        disabled={busy}
        aria-invalid={error ? true : undefined}
        aria-describedby="refine-help"
        onChange={(e) => {
          setInstruction(e.target.value);
          setError(null);
        }}
      />
      <p
        id="refine-help"
        className={error ? "text-xs text-danger" : "text-xs text-muted-foreground"}
        role={error ? "alert" : undefined}
      >
        {error ??
          "Continues this run: the Copywriter revises the current copy (including your edits), every check re-runs, and you approve again before anything is published."}
      </p>
      <Button type="submit" variant="outline" className="self-start" disabled={busy}>
        <Wand2 aria-hidden /> Refine drafts
      </Button>
    </form>
  );
}
