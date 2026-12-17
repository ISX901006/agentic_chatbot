import type { CampaignRun, Channel } from "./campaign";
import type { ChannelCopy, Claim } from "./copy";
import type { EvidencePack, JudgeScore, Plan } from "./plan";
import type { Estimate } from "./estimate";

export type StepName =
  "plan" | "research" | "draft" | "guard" | "estimate" | "approval" | "publish";
export type StepStatus = "running" | "succeeded" | "failed" | "skipped" | "waiting";

export const STEP_LABELS: Record<StepName, string> = {
  plan: "Planning",
  research: "Searching knowledge",
  draft: "Drafting copy",
  guard: "Checking claims",
  estimate: "Estimating reach",
  approval: "Awaiting approval",
  publish: "Publishing (simulated)",
};

export interface ToolCallRecord {
  tool: string;
  permission: "read" | "write";
  input: unknown;
  outputSummary: string;
  durationMs: number;
}

export type LayerStatus = "pass" | "fail" | "warn" | "skipped";
export interface ValidationLayerResult {
  layer: 1 | 2 | 3 | 4 | 5;
  name: string;
  status: LayerStatus;
  details: string[];
}

export interface RunStep {
  id: string;
  runId: string;
  name: StepName;
  agent: string;
  attempt: number;
  status: StepStatus;
  startedAt: string;
  finishedAt: string | null;
  durationMs: number | null;
  input: unknown;
  output: unknown;
  error: string | null;
  toolCalls: ToolCallRecord[];
  validation: ValidationLayerResult[];
}

export type Severity = "hard" | "soft";
export interface Violation {
  rule: string;
  severity: Severity;
  message: string;
  excerpt?: string;
}

export type VariantStatus = "passed" | "failed" | "approved" | "rejected" | "published";
export interface Variant {
  id: string;
  runId: string;
  channel: Channel;
  revision: number;
  copy: ChannelCopy;
  claims: Claim[];
  complianceScore: number;
  status: VariantStatus;
  violations: Violation[];
  judge: JudgeScore | null;
  validation: ValidationLayerResult[];
}

export interface Approval {
  id: string;
  runId: string;
  decision: "approved" | "rejected";
  actor: string;
  reason: string | null;
  token: string | null;
  createdAt: string;
}

export interface AuditEntry {
  id: string;
  runId: string;
  actor: string;
  action: string;
  detail: string;
  createdAt: string;
}

/** The full read model returned by GET /api/runs/:id. */
export interface RunDetail {
  run: CampaignRun;
  steps: RunStep[];
  plan: Plan | null;
  evidence: EvidencePack | null;
  variants: Variant[];
  estimate: Estimate | null;
  approval: Omit<Approval, "token"> | null;
  audit: AuditEntry[];
}

export interface RunSummary {
  id: string;
  goal: string;
  status: CampaignRun["status"];
  createdAt: string;
  providerMode: CampaignRun["providerMode"];
}

export interface AppInfo {
  providerMode: "openai" | "demo";
  model: string | null;
  retrieval: "hybrid" | "bm25";
  persistence: "memory" | "postgres";
}
