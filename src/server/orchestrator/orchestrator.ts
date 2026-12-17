import type { CampaignControls, Channel } from "@/domain/campaign";
import type { DraftVariant } from "@/domain/copy";
import type { FactTable } from "@/domain/facts";
import type { EvidencePack, Plan } from "@/domain/plan";
import type { Variant } from "@/domain/run";
import { runAnalyst } from "@/server/agents/analyst";
import type { RevisionFeedback } from "@/server/agents/contracts";
import { runCopywriter } from "@/server/agents/copywriter";
import { revisionFeedback, runGuardian, type GuardedVariant } from "@/server/agents/guardian";
import { runPlanner } from "@/server/agents/planner";
import { evidenceChunks, RESEARCH_TOOLS, runResearcher } from "@/server/agents/researcher";
import type { LlmProvider } from "@/server/providers/llm";
import type { Retriever } from "@/server/rag/types";
import type { RunRepository } from "@/server/repositories/run-repository";
import type { ToolRegistry } from "@/server/tools/registry";
import { RunCancelledError } from "./errors";
import { appendAudit, runStep, systemClock, type Clock, type StepSpec } from "./step-runner";

export const MAX_REVISIONS = 2;
export const DEFAULT_STEP_TIMEOUT_MS = 60_000;

export interface OrchestratorDeps {
  repo: RunRepository;
  llm: LlmProvider;
  tools: ToolRegistry;
  retriever: Retriever;
  facts: () => FactTable;
  clock?: Clock;
  stepTimeoutMs?: number;
  maxRevisions?: number;
}

interface RunCtx {
  runId: string;
  goal: string;
  controls: CampaignControls;
  signal: AbortSignal;
}

/**
 * Deterministic state machine (not an LLM): plan -> research -> (draft ->
 * guard) x up to 1 + MAX_REVISIONS -> estimate -> awaiting_approval | escalated.
 * Human decisions are handled by decisions.ts.
 */
export class Orchestrator {
  private readonly controllers = new Map<string, AbortController>();
  readonly clock: Clock;

  constructor(readonly deps: OrchestratorDeps) {
    this.clock = deps.clock ?? systemClock;
  }

  /** Abort in-flight work in this process (status change is persisted by decisions.cancelRun). */
  abort(runId: string) {
    this.controllers.get(runId)?.abort(new RunCancelledError());
  }

  async execute(runId: string): Promise<void> {
    const record = await this.deps.repo.get(runId);
    if (!record) return;
    const ac = new AbortController();
    this.controllers.set(runId, ac);
    const ctx: RunCtx = {
      runId,
      goal: record.run.goal,
      controls: record.run.controls,
      signal: ac.signal,
    };
    try {
      await this.deps.repo.update(runId, (r) => {
        r.run.status = "running";
        appendAudit(
          r,
          this.clock,
          "system",
          "run.started",
          `provider ${this.deps.llm.mode}/${this.deps.llm.model}`,
        );
      });
      await this.pipeline(ctx);
    } catch (err) {
      await this.fail(ctx, err as Error);
    } finally {
      this.controllers.delete(runId);
    }
  }

  private step<T>(ctx: RunCtx, spec: StepSpec<T>): Promise<T> {
    const deps = {
      repo: this.deps.repo,
      clock: this.clock,
      timeoutMs: this.deps.stepTimeoutMs ?? DEFAULT_STEP_TIMEOUT_MS,
    };
    return this.ensureActive(ctx).then(() => runStep(deps, ctx, spec));
  }

  private async ensureActive(ctx: RunCtx) {
    const r = await this.deps.repo.get(ctx.runId);
    if (!r || r.run.status === "cancelled" || ctx.signal.aborted) throw new RunCancelledError();
  }

  private async pipeline(ctx: RunCtx) {
    const { llm, tools, repo } = this.deps;
    const plan = await this.step(ctx, {
      name: "plan",
      agent: "Planner",
      input: { goal: ctx.goal, controls: ctx.controls },
      execute: (s) => runPlanner(llm, { goal: ctx.goal, controls: ctx.controls }, s),
    });
    await repo.update(ctx.runId, (r) => void (r.plan = plan));
    const evidence = await this.step<EvidencePack>(ctx, {
      name: "research",
      agent: "Researcher",
      input: { queries: plan.researchQueries },
      summarize: (e) => ({
        retrievalMode: e.retrievalMode,
        fallbackReason: e.fallbackReason,
        citations: e.citations.map((c) => c.chunkId),
        keyFacts: e.keyFacts,
      }),
      execute: (s) =>
        runResearcher(
          { llm, tools: tools.scoped(RESEARCH_TOOLS) },
          { goal: ctx.goal, plan },
          { runId: ctx.runId, signal: s },
        ),
    });
    await repo.update(ctx.runId, (r) => void (r.evidence = evidence));
    const allPassed = await this.draftAndGuard(ctx, plan, evidence);
    const estimate = await this.step(ctx, {
      name: "estimate",
      agent: "Analyst",
      input: { channels: ctx.controls.channels },
      execute: async () => runAnalyst(ctx.controls.channels),
    });
    await repo.update(ctx.runId, (r) => void (r.estimate = estimate));
    await this.openApprovalGate(ctx, allPassed);
  }

  /** Revision loop with a hard bound: 1 draft + at most maxRevisions revisions, then escalate. */
  private async draftAndGuard(ctx: RunCtx, plan: Plan, evidence: EvidencePack): Promise<boolean> {
    const max = this.deps.maxRevisions ?? MAX_REVISIONS;
    const chunks = evidenceChunks(evidence, (id) => this.deps.retriever.getChunk(id));
    const evidenceIds = new Set(evidence.citations.map((c) => c.chunkId));
    let channels: Channel[] = ctx.controls.channels;
    let feedback: RevisionFeedback[] = [];
    for (let attempt = 1; attempt <= max + 1; attempt++) {
      const controls = { ...ctx.controls, channels };
      const drafts = await this.step<DraftVariant[]>(ctx, {
        name: "draft",
        agent: "Copywriter",
        attempt,
        input: { attempt, channels, feedback },
        execute: (s) =>
          runCopywriter(
            this.deps.llm,
            {
              goal: ctx.goal,
              controls,
              plan,
              keyFacts: evidence.keyFacts,
              chunks,
              attempt,
              feedback,
            },
            s,
          ),
      });
      const guarded = await this.step<GuardedVariant[]>(ctx, {
        name: "guard",
        agent: "Brand Guardian",
        attempt,
        input: { attempt, channels },
        summarize: (g) =>
          g.map((v) => ({
            channel: v.draft.copy.channel,
            passed: v.passed,
            complianceScore: v.complianceScore,
            violations: v.violations.map((x) => x.rule),
          })),
        execute: (s) =>
          runGuardian(
            { llm: this.deps.llm, facts: this.deps.facts() },
            { goal: ctx.goal, controls, drafts, evidenceIds },
            s,
          ),
      });
      await this.saveVariants(ctx, guarded, attempt);
      const failing = guarded.filter((g) => !g.passed);
      if (failing.length === 0) return true;
      if (attempt > max) return false;
      channels = failing.map((g) => g.draft.copy.channel);
      feedback = revisionFeedback(guarded);
    }
    return false;
  }

  private saveVariants(ctx: RunCtx, guarded: GuardedVariant[], attempt: number) {
    return this.deps.repo.update(ctx.runId, (r) => {
      r.run.revisionCount = attempt - 1;
      for (const g of guarded) {
        const v: Variant = {
          id: this.clock.id("var"),
          runId: ctx.runId,
          channel: g.draft.copy.channel,
          revision: attempt,
          copy: g.draft.copy,
          claims: g.draft.claims,
          complianceScore: g.complianceScore,
          status: g.passed ? "passed" : "failed",
          violations: g.violations,
          judge: g.judge,
          validation: g.validation,
        };
        r.variants.push(v);
      }
    });
  }

  private openApprovalGate(ctx: RunCtx, allPassed: boolean) {
    return this.deps.repo.update(ctx.runId, (r) => {
      const now = this.clock.now().toISOString();
      r.steps.push({
        id: this.clock.id("step"),
        runId: ctx.runId,
        name: "approval",
        agent: "Human reviewer",
        attempt: 1,
        status: "waiting",
        startedAt: now,
        finishedAt: null,
        durationMs: null,
        input: { allPassed },
        output: null,
        error: null,
        toolCalls: [],
        validation: [],
      });
      r.run.status = allPassed ? "awaiting_approval" : "escalated";
      const detail = allPassed
        ? "All variants passed layers 1-4"
        : `Hard checks still failing after ${this.deps.maxRevisions ?? MAX_REVISIONS} revisions`;
      appendAudit(
        r,
        this.clock,
        "system",
        allPassed ? "run.awaiting_approval" : "run.escalated",
        detail,
      );
    });
  }

  private async fail(ctx: RunCtx, err: Error) {
    const cancelled = err instanceof RunCancelledError || ctx.signal.aborted;
    await this.deps.repo
      .update(ctx.runId, (r) => {
        if (cancelled) {
          if (r.run.status !== "cancelled")
            appendAudit(r, this.clock, "system", "run.cancelled", "Stopped during execution");
          r.run.status = "cancelled";
          return;
        }
        r.run.status = "failed";
        r.run.error = err.message.slice(0, 300);
        appendAudit(r, this.clock, "system", "run.failed", r.run.error);
      })
      .catch(() => undefined);
  }
}
