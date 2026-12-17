import { z } from "zod";
import { campaignControlsSchema, channelSchema, RUN_STATUSES } from "./campaign";
import { channelCopySchema, claimSchema } from "./copy";
import { estimateSchema } from "./estimate";
import { evidencePackSchema, judgeScoreSchema, planSchema } from "./plan";

/**
 * Runtime contract for API responses. Mirrors the FastAPI OpenAPI schema
 * (apps/api/app/domain/models.py); the API client parses every response with
 * these so a contract drift surfaces as a clear error, not a broken render.
 */
export const STEP_NAMES = [
  "plan",
  "research",
  "draft",
  "guard",
  "estimate",
  "approval",
  "publish",
] as const;
export type StepName = (typeof STEP_NAMES)[number];
export const stepStatusSchema = z.enum(["running", "succeeded", "failed", "skipped", "waiting"]);
export type StepStatus = z.infer<typeof stepStatusSchema>;

export const STEP_LABELS: Record<StepName, string> = {
  plan: "Planning",
  research: "Searching knowledge",
  draft: "Drafting copy",
  guard: "Checking claims",
  estimate: "Estimating reach",
  approval: "Awaiting approval",
  publish: "Publishing (simulated)",
};

export const toolCallSchema = z.object({
  tool: z.string(),
  permission: z.enum(["read", "write"]),
  input: z.unknown(),
  outputSummary: z.string(),
  durationMs: z.number(),
});
export type ToolCallRecord = z.infer<typeof toolCallSchema>;

export const validationLayerSchema = z.object({
  layer: z.number().int().min(1).max(5),
  name: z.string(),
  status: z.enum(["pass", "fail", "warn", "skipped", "pending"]),
  details: z.array(z.string()),
});
export type ValidationLayerResult = z.infer<typeof validationLayerSchema>;

export const runStepSchema = z.object({
  id: z.string(),
  runId: z.string(),
  name: z.enum(STEP_NAMES),
  agent: z.string(),
  attempt: z.number().int(),
  status: stepStatusSchema,
  startedAt: z.string(),
  finishedAt: z.string().nullable(),
  durationMs: z.number().nullable(),
  input: z.unknown(),
  output: z.unknown(),
  error: z.string().nullable(),
  toolCalls: z.array(toolCallSchema),
  validation: z.array(validationLayerSchema),
});
export type RunStep = z.infer<typeof runStepSchema>;

export const violationSchema = z.object({
  rule: z.string(),
  severity: z.enum(["hard", "soft"]),
  message: z.string(),
  excerpt: z.string().nullable().optional(),
});
export type Violation = z.infer<typeof violationSchema>;

export const variantSchema = z.object({
  id: z.string(),
  runId: z.string(),
  channel: channelSchema,
  revision: z.number().int(),
  copy: channelCopySchema,
  claims: z.array(claimSchema),
  complianceScore: z.number(),
  status: z.enum(["passed", "failed", "approved", "rejected", "published"]),
  violations: z.array(violationSchema),
  judge: judgeScoreSchema.nullable(),
  validation: z.array(validationLayerSchema),
  /** Set when a human reviewer edited this version. */
  editedBy: z.string().nullish(),
  editedAt: z.string().nullish(),
});
export type Variant = z.infer<typeof variantSchema>;

export const approvalSchema = z.object({
  id: z.string(),
  runId: z.string(),
  decision: z.enum(["approved", "rejected"]),
  actor: z.string(),
  reason: z.string().nullable(),
  createdAt: z.string(),
});
export type Approval = z.infer<typeof approvalSchema>;

export const auditEntrySchema = z.object({
  id: z.string(),
  runId: z.string(),
  actor: z.string(),
  action: z.string(),
  detail: z.string(),
  createdAt: z.string(),
});
export type AuditEntry = z.infer<typeof auditEntrySchema>;

export const campaignRunSchema = z.object({
  id: z.string(),
  goal: z.string(),
  controls: campaignControlsSchema,
  status: z.enum(RUN_STATUSES),
  providerMode: z.enum(["openai", "demo"]),
  revisionCount: z.number().int(),
  createdAt: z.string(),
  updatedAt: z.string(),
  error: z.string().nullable(),
});
export type CampaignRun = z.infer<typeof campaignRunSchema>;

export const runDetailSchema = z.object({
  run: campaignRunSchema,
  steps: z.array(runStepSchema),
  plan: planSchema.nullable(),
  evidence: evidencePackSchema.nullable(),
  variants: z.array(variantSchema),
  estimate: estimateSchema.nullable(),
  approval: approvalSchema.nullable(),
  audit: z.array(auditEntrySchema),
});
export type RunDetail = z.infer<typeof runDetailSchema>;

export const runSummarySchema = z.object({
  id: z.string(),
  goal: z.string(),
  status: z.enum(RUN_STATUSES),
  createdAt: z.string(),
  providerMode: z.enum(["openai", "demo"]),
});
export type RunSummary = z.infer<typeof runSummarySchema>;
export const runListSchema = z.object({ runs: z.array(runSummarySchema) });

export const appInfoSchema = z.object({
  providerMode: z.enum(["openai", "demo"]),
  model: z.string().nullable(),
  retrieval: z.enum(["hybrid", "bm25"]),
  persistence: z.enum(["memory", "postgres"]),
});
export type AppInfo = z.infer<typeof appInfoSchema>;

export const apiErrorSchema = z.object({
  error: z.object({ code: z.string(), message: z.string() }),
});
