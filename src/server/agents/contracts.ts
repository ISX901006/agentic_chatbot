import { z } from "zod";
import type { CampaignControls, Channel } from "@/domain/campaign";
import type { FactTable } from "@/domain/facts";
import { judgeOutputSchema, type KeyFact, type Plan } from "@/domain/plan";
import { channelSchema } from "@/domain/campaign";

/** Structured inputs each agent sends to the LLM provider (also read by the mock provider). */
export interface PlanInput {
  goal: string;
  controls: CampaignControls;
}

export interface EvidenceChunk {
  id: string;
  title: string;
  text: string;
}

export interface ResearchInput {
  goal: string;
  queries: string[];
  chunks: EvidenceChunk[];
  facts: FactTable;
}

export interface RevisionFeedback {
  channel: Channel;
  issues: string[];
}

export interface DraftInput {
  goal: string;
  controls: CampaignControls;
  plan: Plan;
  keyFacts: KeyFact[];
  chunks: EvidenceChunk[];
  attempt: number;
  feedback: RevisionFeedback[];
}

export interface JudgeInput {
  goal: string;
  controls: CampaignControls;
  variants: { channel: Channel; text: string }[];
}

export const judgeBatchSchema = z.object({
  scores: z
    .array(judgeOutputSchema.extend({ channel: channelSchema }))
    .min(1)
    .max(3),
});
export type JudgeBatch = z.infer<typeof judgeBatchSchema>;
