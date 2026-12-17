import { Calculator, FileCheck2 } from "lucide-react";
import { formatLengthTarget } from "@/lib/contracts/campaign";
import { formatEstimateLine } from "@/lib/contracts/estimate";
import type { RunDetail } from "@/lib/contracts/run";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Markdown } from "./Markdown";

/** Final agent message after the human decision: outcome, audit reference, estimate. */
export function RunSummary({ detail }: { detail: RunDetail }) {
  const { run, approval, estimate, audit } = detail;
  const published = run.status === "published";
  const text = published
    ? `**Approved by ${approval?.actor ?? "reviewer"}** and published to the simulated channel sandbox. Nothing was sent to real customers.`
    : `**Rejected by ${approval?.actor ?? "reviewer"}.** Reason: ${approval?.reason ?? "(none)"}`;
  return (
    <Card data-testid="run-summary">
      <CardHeader>
        <FileCheck2 aria-hidden className="size-4 text-accent" />
        <h3 className="text-sm font-semibold">Summary</h3>
      </CardHeader>
      <CardContent className="flex flex-col gap-2 text-sm">
        <Markdown>{text}</Markdown>
        <p className="text-xs text-muted-foreground">
          Audit reference: <code>{run.id}</code> · {audit.length} audit entries
          {approval && (
            <>
              {" "}
              · decided{" "}
              <time dateTime={approval.createdAt}>
                {new Date(approval.createdAt).toLocaleString("en-SG")}
              </time>
            </>
          )}
        </p>
        <p className="text-xs text-muted-foreground" data-testid="length-target">
          Length target: {formatLengthTarget(run.controls.wordTarget)}
        </p>
        {estimate && <EstimateLine detail={detail} />}
      </CardContent>
    </Card>
  );
}

export function EstimateLine({ detail }: { detail: RunDetail }) {
  if (!detail.estimate) return null;
  const e = detail.estimate;
  return (
    <div className="rounded-md bg-muted p-2 text-xs">
      <p className="flex items-center gap-1 font-medium">
        <Calculator aria-hidden className="size-3" /> {formatEstimateLine(e)}
      </p>
      <p className="mt-1 text-muted-foreground">
        Assumptions: {e.assumptions.map((a) => a.replace(/\.$/, "")).join("; ")}. {e.caveat}
      </p>
    </div>
  );
}
