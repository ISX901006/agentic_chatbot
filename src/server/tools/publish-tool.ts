import { z } from "zod";
import { channelSchema } from "@/domain/campaign";
import type { ToolDefinition } from "./registry";

export const publishInput = z.object({
  runId: z.string().min(1),
  variantIds: z.array(z.string().min(1)).min(1).max(3),
  channels: z.array(channelSchema).min(1).max(3),
});
export type PublishInput = z.infer<typeof publishInput>;

export interface PublishResult {
  simulated: true;
  sandboxRef: string;
  publishedAt: string;
  channels: string[];
}

/**
 * WRITE tool. Simulated: records a sandbox reference and sends nothing to real
 * customers. Only reachable through the registry with a verified approval token.
 */
export function publishCampaignTool(
  now: () => Date = () => new Date(),
): ToolDefinition<PublishInput, PublishResult> {
  return {
    name: "publishCampaign",
    description: "Publish approved variants to the (simulated) channel sandbox.",
    permission: "write",
    inputSchema: publishInput,
    execute: async (input) => ({
      simulated: true,
      sandboxRef: `sandbox-${input.runId.slice(-8)}`,
      publishedAt: now().toISOString(),
      channels: input.channels,
    }),
    summarize: (o) => `simulated publish ${o.sandboxRef}`,
  };
}
