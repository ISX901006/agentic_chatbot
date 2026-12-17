import { z } from "zod";
import { channelSchema } from "./campaign";

/**
 * Estimate produced by the backend Analyst (deterministic, no LLM).
 * The UI only renders it; all maths lives in apps/api/app/domain/estimate.py.
 */
export const channelEstimateSchema = z.object({
  channel: channelSchema,
  reach: z.number(),
  mediaCostUsd: z.number(),
  formula: z.string(),
});

export const estimateSchema = z.object({
  label: z.string(),
  channels: z.array(channelEstimateSchema),
  totalReach: z.number(),
  totalMediaCostUsd: z.number(),
  costPerThousandReachedUsd: z.number().nullable(),
  assumptions: z.array(z.string()),
  caveat: z.string(),
});
export type ChannelEstimate = z.infer<typeof channelEstimateSchema>;
export type Estimate = z.infer<typeof estimateSchema>;

export function formatEstimateLine(e: Estimate): string {
  const cpm = e.costPerThousandReachedUsd === null ? "n/a" : `US$${e.costPerThousandReachedUsd}`;
  const reach = e.totalReach.toLocaleString("en-US");
  const cost = e.totalMediaCostUsd.toLocaleString("en-US");
  return `${e.label}: ~${reach} people reached for US$${cost} media spend (${cpm} per 1,000 reached).`;
}
