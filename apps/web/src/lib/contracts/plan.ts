import { z } from "zod";
import { channelSchema } from "./campaign";

/** Response-side mirrors of the backend Pydantic models (apps/api/app/domain/models.py). */
export const planSchema = z.object({
  tasks: z.array(z.string()),
  audienceAngle: z.string(),
  channelPlan: z.array(
    z.object({ channel: channelSchema, objective: z.string(), keyMessage: z.string() }),
  ),
  researchQueries: z.array(z.string()),
});
export type Plan = z.infer<typeof planSchema>;

export const keyFactSchema = z.object({
  statement: z.string(),
  citations: z.array(z.string()),
});
export type KeyFact = z.infer<typeof keyFactSchema>;

export const citationSchema = z.object({
  chunkId: z.string(),
  docId: z.string(),
  title: z.string(),
  category: z.string(),
  excerpt: z.string(),
  sourceUrl: z.string(),
  keywordScore: z.number(),
  semanticScore: z.number().nullable(),
  fusedScore: z.number(),
});
export type Citation = z.infer<typeof citationSchema>;

export const evidencePackSchema = z.object({
  queries: z.array(z.string()),
  citations: z.array(citationSchema),
  keyFacts: z.array(keyFactSchema),
  retrievalMode: z.enum(["hybrid", "bm25"]),
  fallbackReason: z.string().nullable(),
});
export type EvidencePack = z.infer<typeof evidencePackSchema>;

export const judgeScoreSchema = z.object({
  brandVoice: z.number(),
  audienceFit: z.number(),
  clarity: z.number(),
  reasons: z.array(z.string()),
});
export type JudgeScore = z.infer<typeof judgeScoreSchema>;

export const judgeAverage = (j: JudgeScore) =>
  Math.round(((j.brandVoice + j.audienceFit + j.clarity) / 3) * 100) / 100;
