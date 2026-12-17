import { planSchema, type Plan } from "@/domain/plan";
import type { LlmProvider } from "@/server/providers/llm";
import { mockPlan } from "@/server/providers/mock/mock-plan";
import type { PlanInput } from "./contracts";
import { controlsLine, renderBrief, SYSTEM_BASE } from "./prompts";
import { generateValidated, SchemaValidationError } from "./structured";
import type { AgentResult } from "./types";

const SHAPE = `{"tasks": string[2-8], "audienceAngle": string, "channelPlan": [{"channel": "email"|"instagram"|"push", "objective": string, "keyMessage": string}] (one per selected channel), "researchQueries": string[1-6] (short keyword queries for a product knowledge base)}`;

/** Planner (LLM, structured output). Schema repair once, then a deterministic template plan. */
export async function runPlanner(
  llm: LlmProvider,
  input: PlanInput,
  signal?: AbortSignal,
): Promise<AgentResult<Plan>> {
  const prompt = `${renderBrief(input.goal)}\n${controlsLine(input.controls)}\nPlan the campaign work. Return JSON: ${SHAPE}`;
  try {
    const r = await generateValidated(
      llm,
      { task: "plan", system: SYSTEM_BASE, prompt, input, signal },
      planSchema,
    );
    const plan = {
      ...r.data,
      channelPlan: r.data.channelPlan.filter((c) => input.controls.channels.includes(c.channel)),
    };
    return { output: plan, toolCalls: [], validation: [r.layer], usage: r.usage };
  } catch (err) {
    if (!(err instanceof SchemaValidationError)) throw err;
    return {
      output: mockPlan(input),
      toolCalls: [],
      usage: [],
      validation: [
        {
          layer: 1,
          name: "Schema",
          status: "warn",
          details: [err.message, "Fallback: deterministic template plan used"],
        },
      ],
    };
  }
}
