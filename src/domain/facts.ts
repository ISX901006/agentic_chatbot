import { z } from "zod";

/** Schema for knowledge/facts.json, the machine-readable source of truth for layer-3 checks. */
const batterySchema = z.object({
  ancOnHours: z.number(),
  ancOnWithCaseHours: z.number(),
  ancOffHours: z.number(),
});
const modelSchema = z.object({
  name: z.string(),
  aliases: z.array(z.string()),
  priceUsd: z.number(),
  battery: batterySchema,
  caseFeatures: z.array(z.string()),
});
export const factTableSchema = z.object({
  version: z.string(),
  product: z.string(),
  currency: z.literal("USD"),
  models: z.object({ standard: modelSchema, wireless: modelSchema }),
  shared: z.object({
    chip: z.string(),
    ipRating: z.string(),
    weightPerEarbudGrams: z.number(),
    bluetooth: z.string(),
    quickChargeMinutes: z.number(),
    quickChargeHours: z.number(),
    recycledContentPercent: z.number(),
    fiberBasedPackagingPercent: z.number(),
    features: z.array(z.string()),
  }),
});
export type FactTable = z.infer<typeof factTableSchema>;
export type ModelKey = keyof FactTable["models"];
