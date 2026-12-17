import type { DraftInput, JudgeInput, PlanInput, ResearchInput } from "@/server/agents/contracts";
import type { LlmProvider, LlmRequest, LlmResponse } from "../llm";
import { mockDraft, mockJudge } from "./mock-copy";
import { mockPlan, mockResearch } from "./mock-plan";

export interface MockProviderOptions {
  /** Simulated latency per call so progress is visible in Demo Mode (labelled in docs). */
  latencyMs?: number;
  /** Test hook: override the raw output for a task (e.g. to return invalid JSON shapes). */
  override?: (req: LlmRequest, attempt: number) => unknown | undefined;
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => {
      clearTimeout(t);
      reject(signal.reason ?? new Error("Aborted"));
    });
  });
}

/** Deterministic provider for Demo Mode and tests. Same input, same output. */
export function createMockProvider(options: MockProviderOptions = {}): LlmProvider {
  const calls = new Map<string, number>();
  return {
    mode: "demo",
    model: "mock-deterministic",
    async generateJson(req: LlmRequest): Promise<LlmResponse> {
      await sleep(options.latencyMs ?? 0, req.signal);
      req.signal?.throwIfAborted();
      const attempt = (calls.get(req.task) ?? 0) + 1;
      calls.set(req.task, attempt);
      const overridden = options.override?.(req, attempt);
      if (overridden !== undefined) return { output: overridden, usage: null };
      return { output: dispatch(req), usage: null };
    },
  };
}

function dispatch(req: LlmRequest): unknown {
  switch (req.task) {
    case "plan":
      return mockPlan(req.input as PlanInput);
    case "research":
      return mockResearch(req.input as ResearchInput);
    case "draft":
      return mockDraft(req.input as DraftInput);
    case "judge":
      return mockJudge(req.input as JudgeInput);
  }
}
