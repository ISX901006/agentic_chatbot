import type { CampaignRun } from "@/domain/campaign";
import type { Estimate } from "@/domain/estimate";
import type { EvidencePack, Plan } from "@/domain/plan";
import type { Approval, AuditEntry, RunDetail, RunStep, RunSummary, Variant } from "@/domain/run";

/**
 * Persistence aggregate for one run. Stored as one document so the in-memory
 * and Postgres implementations share one simple, atomic contract (ADR-005).
 */
export interface RunRecord {
  run: CampaignRun;
  steps: RunStep[];
  plan: Plan | null;
  evidence: EvidencePack | null;
  variants: Variant[];
  estimate: Estimate | null;
  approval: Approval | null;
  /** True once the approval token was used by publishCampaign (single use). */
  tokenConsumed: boolean;
  audit: AuditEntry[];
}

export interface RunRepository {
  readonly kind: "memory" | "postgres";
  create(record: RunRecord): Promise<void>;
  get(id: string): Promise<RunRecord | null>;
  list(limit: number): Promise<RunSummary[]>;
  /** Atomic read-modify-write. The mutator must be synchronous and pure apart from the record. */
  update(id: string, mutate: (record: RunRecord) => void): Promise<RunRecord>;
  countActive(): Promise<number>;
}

export class RunNotFoundError extends Error {
  constructor(id: string) {
    super(`Run ${id} not found`);
    this.name = "RunNotFoundError";
  }
}

/** Read model for the API: never exposes the approval token. */
export function toDetail(r: RunRecord): RunDetail {
  const { token: _token, ...approval } = r.approval ?? { token: null };
  return {
    run: r.run,
    steps: r.steps,
    plan: r.plan,
    evidence: r.evidence,
    variants: r.variants,
    estimate: r.estimate,
    approval: r.approval ? (approval as RunDetail["approval"]) : null,
    audit: r.audit,
  };
}

export const toSummary = (r: RunRecord): RunSummary => ({
  id: r.run.id,
  goal: r.run.goal,
  status: r.run.status,
  createdAt: r.run.createdAt,
  providerMode: r.run.providerMode,
});
