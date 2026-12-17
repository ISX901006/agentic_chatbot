import { z } from "zod";
import { channelSchema } from "./campaign";

/** Planner LLM output contract (validated in layer 1). */
export const planSchema = z.object({
  tasks: z.array(z.string().min(1).max(200)).min(2).max(8),
  audienceAngle: z.string().min(1).max(400),
  channelPlan: z
    .array(
      z.object({
        channel: channelSchema,
        objective: z.string().min(1).max(200),
        keyMessage: z.string().min(1).max(300),
      }),
    )
    .min(1)
    .max(3),
  researchQueries: z.array(z.string().min(2).max(120)).min(1).max(6),
});
export type Plan = z.infer<typeof planSchema>;

export const keyFactSchema = z.object({
  statement: z.string().min(1).max(300),
  citations: z.array(z.string().min(1)).min(1).max(4),
});
export type KeyFact = z.infer<typeof keyFactSchema>;

export const researcherOutputSchema = z.object({
  keyFacts: z.array(keyFactSchema).min(1).max(12),
});
export type ResearcherOutput = z.infer<typeof researcherOutputSchema>;

export interface Citation {
  chunkId: string;
  docId: string;
  title: string;
  category: string;
  excerpt: string;
  sourceUrl: string;
  keywordScore: number;
  semanticScore: number | null;
  fusedScore: number;
}

export interface EvidencePack {
  queries: string[];
  citations: Citation[];
  keyFacts: KeyFact[];
  retrievalMode: "hybrid" | "bm25";
  fallbackReason: string | null;
}

export const judgeOutputSchema = z.object({
  brandVoice: z.number().int().min(1).max(5),
  audienceFit: z.number().int().min(1).max(5),
  clarity: z.number().int().min(1).max(5),
  reasons: z.array(z.string().min(1).max(300)).min(1).max(5),
});
export type JudgeScore = z.infer<typeof judgeOutputSchema>;
export const judgeAverage = (j: JudgeScore) =>
  Math.round(((j.brandVoice + j.audienceFit + j.clarity) / 3) * 100) / 100;
export const JUDGE_THRESHOLD = 3.5;
