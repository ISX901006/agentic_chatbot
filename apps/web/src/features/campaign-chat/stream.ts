import type { RunDetail, RunStep, Variant } from "@/lib/contracts/run";
import { latestByChannel } from "@/lib/contracts/variants";

/**
 * Presentation mapping: turns the RunDetail read model into an ordered list of
 * chat-stream items. No business rules here, only "what to show in what order".
 */
export type StreamItem =
  | { kind: "brief"; key: string; goal: string; createdAt: string }
  | { kind: "step"; key: string; step: RunStep }
  | { kind: "variants"; key: string; variants: Variant[]; editable: boolean }
  | { kind: "approval"; key: string; canApprove: boolean }
  | { kind: "summary"; key: string };

/** Only the newest revision of each channel is offered for approval. */
export const latestVariants = latestByChannel;

const TERMINAL_DECISIONS = new Set(["published", "rejected"]);

export function buildStreamItems(detail: RunDetail): StreamItem[] {
  const items: StreamItem[] = [
    { kind: "brief", key: "brief", goal: detail.run.goal, createdAt: detail.run.createdAt },
  ];
  const visibleSteps = detail.steps.filter((s) => s.name !== "approval" && s.name !== "publish");
  for (const s of visibleSteps) items.push({ kind: "step", key: s.id, step: s });
  const latest = latestVariants(detail.variants);
  const status = detail.run.status;
  const atGate = status === "awaiting_approval" || status === "escalated";
  if (latest.length > 0)
    items.push({ kind: "variants", key: "variants", variants: latest, editable: atGate });
  if (atGate) {
    items.push({
      kind: "approval",
      key: "approval",
      canApprove:
        status === "awaiting_approval" &&
        latest.length > 0 &&
        latest.every((v) => v.status === "passed"),
    });
  }
  if (TERMINAL_DECISIONS.has(status)) items.push({ kind: "summary", key: "summary" });
  return items;
}

/** Text for the aria-live region announcing agent progress to screen readers. */
export function liveStatusText(detail: RunDetail | undefined): string {
  if (!detail) return "";
  const running = detail.steps.find((s) => s.status === "running");
  if (running) return `${running.agent} is working: step ${running.name}.`;
  switch (detail.run.status) {
    case "awaiting_approval":
      return "Drafts are ready and awaiting your approval.";
    case "escalated":
      return "Some drafts fail hard checks, so approval is blocked. Edit, refine or reject.";
    case "published":
      return "Campaign approved and published (simulated).";
    case "rejected":
      return "Campaign rejected.";
    case "failed":
      return `Run failed: ${detail.run.error ?? "unknown error"}.`;
    case "cancelled":
      return "Run stopped.";
    default:
      return "Working...";
  }
}
