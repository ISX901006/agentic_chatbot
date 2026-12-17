import { isActiveStatus, type CreateRunInput } from "@/domain/campaign";
import type { RunDetail, RunSummary } from "@/domain/run";
import { latestByChannel } from "@/domain/variants";
import { InvalidStateError } from "@/server/orchestrator/errors";
import type { Orchestrator } from "@/server/orchestrator/orchestrator";
import { appendAudit } from "@/server/orchestrator/step-runner";
import { RunNotFoundError, toDetail, type RunRecord } from "@/server/repositories/run-repository";
import type { PublishResult } from "@/server/tools/publish-tool";

/** No login in this prototype: a fixed, non-personal actor label for human decisions. */
export const DEMO_REVIEWER = "reviewer (demo session)";
export const MAX_ACTIVE_RUNS = 5;

export class CapacityError extends Error {
  constructor() {
    super(`Too many runs in progress (max ${MAX_ACTIVE_RUNS}). Try again shortly.`);
    this.name = "CapacityError";
  }
}

/**
 * Application service used by the API controllers. Owns use-case rules for
 * human decisions (approve/reject/cancel); the pipeline lives in the orchestrator.
 */
export class RunService {
  constructor(private readonly orchestrator: Orchestrator) {}

  private get repo() {
    return this.orchestrator.deps.repo;
  }
  private get clock() {
    return this.orchestrator.clock;
  }

  /** Creates the run record; the caller schedules `execute` (e.g. with next/server `after`). */
  async create(
    input: CreateRunInput,
  ): Promise<{ detail: RunDetail; execute: () => Promise<void> }> {
    if ((await this.repo.countActive()) >= MAX_ACTIVE_RUNS) throw new CapacityError();
    const now = this.clock.now().toISOString();
    const id = this.clock.id("run");
    const record: RunRecord = {
      run: {
        id,
        goal: input.goal,
        controls: input.controls,
        status: "queued",
        providerMode: this.orchestrator.deps.llm.mode,
        revisionCount: 0,
        createdAt: now,
        updatedAt: now,
        error: null,
      },
      steps: [],
      plan: null,
      evidence: null,
      variants: [],
      estimate: null,
      approval: null,
      tokenConsumed: false,
      audit: [],
    };
    appendAudit(
      record,
      this.clock,
      DEMO_REVIEWER,
      "run.created",
      `channels=${input.controls.channels.join(",")} audience=${input.controls.audience}`,
    );
    await this.repo.create(record);
    return { detail: toDetail(record), execute: () => this.orchestrator.execute(id) };
  }

  async get(id: string): Promise<RunDetail> {
    const r = await this.repo.get(id);
    if (!r) throw new RunNotFoundError(id);
    return toDetail(r);
  }

  list(limit = 50): Promise<RunSummary[]> {
    return this.repo.list(limit);
  }

  async cancel(id: string): Promise<RunDetail> {
    const r = await this.repo.update(id, (rec) => {
      if (!isActiveStatus(rec.run.status))
        throw new InvalidStateError(`Run is ${rec.run.status}; only running runs can be stopped`);
      rec.run.status = "cancelled";
      appendAudit(rec, this.clock, DEMO_REVIEWER, "run.cancelled", "Stopped by user");
    });
    this.orchestrator.abort(id);
    return toDetail(r);
  }

  async reject(id: string, reason: string): Promise<RunDetail> {
    const r = await this.repo.update(id, (rec) => {
      if (rec.run.status !== "awaiting_approval" && rec.run.status !== "escalated")
        throw new InvalidStateError(`Run is ${rec.run.status}; nothing to reject`);
      const now = this.clock.now().toISOString();
      rec.approval = {
        id: this.clock.id("apr"),
        runId: id,
        decision: "rejected",
        actor: DEMO_REVIEWER,
        reason,
        token: null,
        createdAt: now,
      };
      for (const v of latestByChannel(rec.variants)) v.status = "rejected";
      closeApprovalStep(rec, now, "succeeded", { decision: "rejected", reason });
      rec.run.status = "rejected";
      appendAudit(rec, this.clock, DEMO_REVIEWER, "approval.rejected", reason);
    });
    return toDetail(r);
  }

  /** Human approval -> one-time token -> publishCampaign through the registry (which re-verifies the token). */
  async approve(id: string): Promise<RunDetail> {
    const token = crypto.randomUUID();
    const approved = await this.repo.update(id, (rec) => {
      if (rec.run.status !== "awaiting_approval")
        throw new InvalidStateError(`Run is ${rec.run.status}; approval is not allowed`);
      if (!latestByChannel(rec.variants).every((v) => v.status === "passed"))
        throw new InvalidStateError("All variants must pass validation before approval");
      const now = this.clock.now().toISOString();
      rec.approval = {
        id: this.clock.id("apr"),
        runId: id,
        decision: "approved",
        actor: DEMO_REVIEWER,
        reason: null,
        token,
        createdAt: now,
      };
      closeApprovalStep(rec, now, "succeeded", { decision: "approved" });
      appendAudit(
        rec,
        this.clock,
        DEMO_REVIEWER,
        "approval.approved",
        "Approval token issued (single use)",
      );
    });
    const latest = latestByChannel(approved.variants);
    const { output, record } = await this.orchestrator.deps.tools.invoke<PublishResult>(
      "publishCampaign",
      { runId: id, variantIds: latest.map((v) => v.id), channels: latest.map((v) => v.channel) },
      { runId: id, approvalToken: token },
    );
    const done = await this.repo.update(id, (rec) => {
      rec.tokenConsumed = true;
      for (const v of latestByChannel(rec.variants)) v.status = "published";
      const now = this.clock.now().toISOString();
      rec.steps.push({
        id: this.clock.id("step"),
        runId: id,
        name: "publish",
        agent: "Tool registry",
        attempt: 1,
        status: "succeeded",
        startedAt: now,
        finishedAt: now,
        durationMs: record.durationMs,
        input: record.input,
        output,
        error: null,
        toolCalls: [record],
        validation: [],
      });
      rec.run.status = "published";
      appendAudit(
        rec,
        this.clock,
        DEMO_REVIEWER,
        "tool.publishCampaign",
        `write · ${record.outputSummary}`,
      );
    });
    return toDetail(done);
  }

  /** Used by the tool registry: token must match an approved, unconsumed approval for this run. */
  async verifyApproval(runId: string, token: string): Promise<boolean> {
    const r = await this.repo.get(runId);
    return Boolean(
      r && r.approval?.decision === "approved" && r.approval.token === token && !r.tokenConsumed,
    );
  }
}

function closeApprovalStep(rec: RunRecord, now: string, status: "succeeded", output: unknown) {
  const step = rec.steps.find((s) => s.name === "approval" && s.status === "waiting");
  if (!step) return;
  Object.assign(step, {
    status,
    finishedAt: now,
    durationMs: Date.parse(now) - Date.parse(step.startedAt),
    output,
  });
}
