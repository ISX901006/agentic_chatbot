import type { Channel } from "@/domain/campaign";
import { estimateCampaign, type Estimate } from "@/domain/estimate";
import type { AgentResult } from "./types";

/** Analyst: deterministic estimate only (no LLM), so every number is reproducible. */
export function runAnalyst(channels: Channel[]): AgentResult<Estimate> {
  return {
    output: estimateCampaign(channels),
    toolCalls: [],
    usage: [],
    validation: [
      {
        layer: 3,
        name: "Deterministic maths",
        status: "pass",
        details: ["No LLM; assumptions listed with the result"],
      },
    ],
  };
}
