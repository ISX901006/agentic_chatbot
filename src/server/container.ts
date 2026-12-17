import "server-only";
import type { AppInfo } from "@/domain/run";
import { readConfig, type ServerConfig } from "./config/env";
import { Orchestrator } from "./orchestrator/orchestrator";
import type { LlmProvider } from "./providers/llm";
import { createMockProvider } from "./providers/mock/mock-provider";
import { createOpenAIEmbedder } from "./providers/openai-embedder";
import { createOpenAIProvider } from "./providers/openai-provider";
import { createRetriever, getKnowledgeIndex } from "./rag";
import { InMemoryRunRepository } from "./repositories/memory-repository";
import type { RunRepository } from "./repositories/run-repository";
import { RunService } from "./services/run-service";
import { getFactTableTool, loadFactTable, searchKnowledgeTool } from "./tools/knowledge-tools";
import { publishCampaignTool } from "./tools/publish-tool";
import { ToolRegistry } from "./tools/registry";

/** Demo Mode latency so agent progress is visible in the UI (documented in ADR-003). */
const DEMO_LATENCY_MS = 700;

interface Container {
  config: ServerConfig;
  service: RunService;
  info: AppInfo;
}

function build(): Container {
  const config = readConfig();
  const live = config.mode === "openai" && config.openaiApiKey && config.model;
  const llm: LlmProvider = live
    ? createOpenAIProvider(config.openaiApiKey as string, config.model as string)
    : createMockProvider({ latencyMs: DEMO_LATENCY_MS });
  const embedder = live
    ? createOpenAIEmbedder(config.openaiApiKey as string, config.embeddingModel)
    : null;
  const retriever = createRetriever(embedder);
  const repo: RunRepository = new InMemoryRunRepository();
  // The registry verifies approval tokens through the service; wire lazily to avoid a cycle.
  let service: RunService | null = null;
  const tools = new ToolRegistry((runId, token) =>
    service ? service.verifyApproval(runId, token) : Promise.resolve(false),
  )
    .register(searchKnowledgeTool(retriever))
    .register(getFactTableTool())
    .register(publishCampaignTool());
  const orchestrator = new Orchestrator({ repo, llm, tools, retriever, facts: loadFactTable });
  service = new RunService(orchestrator);
  const hasVectors = getKnowledgeIndex().vectors.size > 0;
  return {
    config,
    service,
    info: {
      providerMode: llm.mode,
      model: live ? config.model : null,
      retrieval: embedder && hasVectors ? "hybrid" : "bm25",
      persistence: repo.kind,
    },
  };
}

// Survive dev hot reloads: one container per server process.
const globalRef = globalThis as unknown as { __campaignStudio?: Container };

export function getContainer(): Container {
  globalRef.__campaignStudio ??= build();
  return globalRef.__campaignStudio;
}
