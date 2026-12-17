import type { CreateRunInput } from "@/domain/campaign";
import { Orchestrator } from "@/server/orchestrator/orchestrator";
import type { LlmProvider } from "@/server/providers/llm";
import {
  createMockProvider,
  type MockProviderOptions,
} from "@/server/providers/mock/mock-provider";
import { createRetriever } from "@/server/rag";
import { InMemoryRunRepository } from "@/server/repositories/memory-repository";
import { RunService } from "@/server/services/run-service";
import {
  getFactTableTool,
  loadFactTable,
  searchKnowledgeTool,
} from "@/server/tools/knowledge-tools";
import { publishCampaignTool } from "@/server/tools/publish-tool";
import { ToolRegistry } from "@/server/tools/registry";

export const DEMO_BRIEF: CreateRunInput = {
  goal: "Promote AirPods 5 to young professionals commuting on the MRT in Singapore for Chinese New Year. Email, Instagram and push. Playful but premium.",
  controls: {
    channels: ["email", "instagram", "push"],
    audience: "mrt-commuter",
    tone: "playful-premium",
  },
};

/** Full server stack with the deterministic mock provider (no network). */
export function makeStack(
  opts: {
    mock?: MockProviderOptions;
    llm?: LlmProvider;
    maxRevisions?: number;
    stepTimeoutMs?: number;
  } = {},
) {
  const repo = new InMemoryRunRepository();
  const retriever = createRetriever(null);
  const llm = opts.llm ?? createMockProvider(opts.mock);
  let service: RunService | null = null;
  const tools = new ToolRegistry((runId, token) => service!.verifyApproval(runId, token))
    .register(searchKnowledgeTool(retriever))
    .register(getFactTableTool())
    .register(publishCampaignTool());
  const orchestrator = new Orchestrator({
    repo,
    llm,
    tools,
    retriever,
    facts: loadFactTable,
    maxRevisions: opts.maxRevisions,
    stepTimeoutMs: opts.stepTimeoutMs,
  });
  service = new RunService(orchestrator);
  return { repo, tools, orchestrator, service };
}

/** Create a run and execute it to completion (or to the approval gate). */
export async function runToGate(
  stack: ReturnType<typeof makeStack>,
  input: CreateRunInput = DEMO_BRIEF,
) {
  const { detail, execute } = await stack.service.create(input);
  await execute();
  return stack.service.get(detail.run.id);
}
