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

export function appendAudit(r: RunRecord, clock: Clock, actor: string, action: string, detail: string) {
  const entry: AuditEntry = { id: clock.id("aud"), runId: r.run.id, actor, action, detail, createdAt: clock.now().toISOString() };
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

/**
 * Runs one agent step with a timeout and cancellation, and records it
 * (status, input/output JSON, duration, tool calls, validation, error) for the
 * trace UI and audit log. Every step goes through here: nothing is unrecorded.
 */
export async function runStep<T>(
  deps: { repo: RunRepository; clock: Clock; timeoutMs: number },
  ctx: { runId: string; signal: AbortSignal },
  spec: StepSpec<T>,
): Promise<T> {
  const step: RunStep = {
    id: deps.clock.id("step"), runId: ctx.runId, name: spec.name, agent: spec.agent, attempt: spec.attempt ?? 1,
    status: "running", startedAt: deps.clock.now().toISOString(), finishedAt: null, durationMs: null,
    input: spec.input, output: null, error: null, toolCalls: [], validation: [],
  };
  await deps.repo.update(ctx.runId, (r) => void r.steps.push(step));
  const started = performance.now();
  const timeout = AbortSignal.timeout(deps.timeoutMs);
  const signal = AbortSignal.any([ctx.signal, timeout]);
  const finish = (patch: Partial<RunStep>, audit: [string, string]) =>
    deps.repo.update(ctx.runId, (r) => {
      const s = r.steps.find((x) => x.id === step.id);
      if (s) Object.assign(s, { finishedAt: deps.clock.now().toISOString(), durationMs: Math.round(performance.now() - started), ...patch });
      for (const t of patch.toolCalls ?? []) appendAudit(r, deps.clock, `agent:${spec.agent}`, `tool.${t.tool}`, `${t.permission} · ${t.outputSummary}`);
      appendAudit(r, deps.clock, `agent:${spec.agent}`, audit[0], audit[1]);
    });
  try {
    const result = await raceAbort(spec.execute(signal), signal);
    const failed = result.verdict?.status === "failed";
    await finish(
      { status: failed ? "failed" : "succeeded", error: result.verdict?.message ?? null, output: spec.summarize ? spec.summarize(result.output) : result.output, toolCalls: result.toolCalls, validation: result.validation },
      [`step.${spec.name}.${failed ? "verdict_failed" : "succeeded"}`, result.verdict?.message ?? `attempt ${step.attempt}`],
    );
    return result.output;
  } catch (err) {
    const error = ctx.signal.aborted ? new RunCancelledError() : timeout.aborted ? new StepTimeoutError(spec.name, deps.timeoutMs) : (err as Error);
    await finish({ status: "failed", error: error.message }, [`step.${spec.name}.failed`, error.message]);
    throw error;
  }
}
