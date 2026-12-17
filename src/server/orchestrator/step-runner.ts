import type { AuditEntry, RunStep, StepName } from "@/domain/run";
import type { AgentResult } from "@/server/agents/types";
import type { RunRecord, RunRepository } from "@/server/repositories/run-repository";
import { RunCancelledError, StepTimeoutError } from "./errors";

export interface Clock {
  now(): Date;
  id(prefix: string): string;
}

export const systemClock: Clock = {
  now: () => new Date(),
  id: (prefix) => `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`,
};

export function appendAudit(
  r: RunRecord,
  clock: Clock,
  actor: string,
  action: string,
  detail: string,
) {
  const entry: AuditEntry = {
    id: clock.id("aud"),
    runId: r.run.id,
    actor,
    action,
    detail,
    createdAt: clock.now().toISOString(),
  };
  r.audit.push(entry);
  r.run.updatedAt = entry.createdAt;
}

export interface StepSpec<T> {
  name: StepName;
  agent: string;
  attempt?: number;
  input: unknown;
  /** Trace-friendly view of the output (defaults to the output itself). */
  summarize?: (output: T) => unknown;
  execute: (signal: AbortSignal) => Promise<AgentResult<T>>;
}

/** Rejects as soon as the signal aborts, even if the work itself ignores the signal. */
function raceAbort<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  return Promise.race([
    work,
    new Promise<never>((_, reject) => {
      if (signal.aborted) reject(signal.reason);
      signal.addEventListener("abort", () => reject(signal.reason), { once: true });
    }),
  ]);
}

type StepDeps = { repo: RunRepository; clock: Clock; timeoutMs: number };

function newStep(deps: StepDeps, runId: string, spec: StepSpec<unknown>): RunStep {
  return {
    id: deps.clock.id("step"),
    runId,
    name: spec.name,
    agent: spec.agent,
    attempt: spec.attempt ?? 1,
    status: "running",
    startedAt: deps.clock.now().toISOString(),
    finishedAt: null,
    durationMs: null,
    input: spec.input,
    output: null,
    error: null,
    toolCalls: [],
    validation: [],
  };
}

/** Persist the step outcome plus one audit entry per tool call and one for the step. */
function finishStep(deps: StepDeps, step: RunStep, started: number) {
  return (patch: Partial<RunStep>, action: string, detail: string) =>
    deps.repo.update(step.runId, (r) => {
      const s = r.steps.find((x) => x.id === step.id);
      const durationMs = Math.round(performance.now() - started);
      if (s) Object.assign(s, { finishedAt: deps.clock.now().toISOString(), durationMs, ...patch });
      const actor = `agent:${step.agent}`;
      for (const t of patch.toolCalls ?? []) {
        appendAudit(r, deps.clock, actor, `tool.${t.tool}`, `${t.permission} · ${t.outputSummary}`);
      }
      appendAudit(r, deps.clock, actor, action, detail);
    });
}

/**
 * Runs one agent step with a timeout and cancellation, and records it
 * (status, input/output JSON, duration, tool calls, validation, error) for the
 * trace UI and audit log. Every step goes through here: nothing is unrecorded.
 */
export async function runStep<T>(
  deps: StepDeps,
  ctx: { runId: string; signal: AbortSignal },
  spec: StepSpec<T>,
): Promise<T> {
  const step = newStep(deps, ctx.runId, spec as StepSpec<unknown>);
  await deps.repo.update(ctx.runId, (r) => void r.steps.push(step));
  const finish = finishStep(deps, step, performance.now());
  const timeout = AbortSignal.timeout(deps.timeoutMs);
  const signal = AbortSignal.any([ctx.signal, timeout]);
  try {
    const result = await raceAbort(spec.execute(signal), signal);
    const failed = result.verdict?.status === "failed";
    const patch: Partial<RunStep> = {
      status: failed ? "failed" : "succeeded",
      error: result.verdict?.message ?? null,
      output: spec.summarize ? spec.summarize(result.output) : result.output,
      toolCalls: result.toolCalls,
      validation: result.validation,
    };
    const action = `step.${spec.name}.${failed ? "verdict_failed" : "succeeded"}`;
    await finish(patch, action, result.verdict?.message ?? `attempt ${step.attempt}`);
    return result.output;
  } catch (err) {
    const error = ctx.signal.aborted
      ? new RunCancelledError()
      : timeout.aborted
        ? new StepTimeoutError(spec.name, deps.timeoutMs)
        : (err as Error);
    await finish(
      { status: "failed", error: error.message },
      `step.${spec.name}.failed`,
      error.message,
    );
    throw error;
  }
}
