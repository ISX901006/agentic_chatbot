import type { ToolCallRecord, ValidationLayerResult } from "@/domain/run";
import type { LlmUsage } from "@/server/providers/llm";

/** What every agent returns to the orchestrator; recorded verbatim in the trace. */
export interface AgentResult<T> {
  output: T;
  toolCalls: ToolCallRecord[];
  validation: ValidationLayerResult[];
  usage: LlmUsage[];
  /** Agents can complete but report a failed verdict (e.g. Guardian found violations). */
  verdict?: { status: "failed"; message: string };
}
