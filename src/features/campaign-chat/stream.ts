import type { RunDetail, RunStep, Variant } from "@/domain/run";

/**
 * Presentation mapping: turns the RunDetail read model into an ordered list of
 * chat-stream items. No business rules here, only "what to show in what order".
 */
export type StreamItem =
  | { kind: "brief"; key: string; goal: string; createdAt: string }
  | { kind: "step"; key: string; step: RunStep }
  | { kind: "variants"; key: string; variants: Variant[] }
  | { kind: "approval"; key: string; canApprove: boolean }
  | { kind: "summary"; key: string };

/** Only the newest revision of each channel is offered for approval. */
export function latestVariants(variants: Variant[]): Variant[] {
  const byChannel = new Map<string, Variant>();
  for (const v of variants) {
    const current = byChannel.get(v.channel);
    if (!current || v.revision > current.revision) byChannel.set(v.channel, v);
  }
  return [...byChannel.values()];
}

const TERMINAL_DECISIONS = new Set(["published", "rejected"]);

export function buildStreamItems(detail: RunDetail): StreamItem[] {
  const items: StreamItem[] = [
    { kind: "brief", key: "brief", goal: detail.run.goal, createdAt: detail.run.createdAt },
  ];
  const visibleSteps = detail.steps.filter((s) => s.name !== "approval" && s.name !== "publish");
  for (const s of visibleSteps) items.push({ kind: "step", key: s.id, step: s });
  const latest = latestVariants(detail.variants);
  if (latest.length > 0) items.push({ kind: "variants", key: "variants", variants: latest });
  const status = detail.run.status;
  if (status === "awaiting_approval" || status === "escalated") {
    items.push({
      kind: "approval",
      key: "approval",
      canApprove: status === "awaiting_approval" && latest.length > 0 && latest.every((v) => v.status === "passed"),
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
      return "Drafts still fail hard checks after two revisions. Human review needed.";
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
