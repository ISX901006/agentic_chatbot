import { readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { factTableSchema, type FactTable } from "@/domain/facts";
import { KNOWLEDGE_CATEGORIES, type Retriever, type SearchResult } from "@/server/rag/types";
import type { ToolDefinition } from "./registry";

export const searchKnowledgeInput = z.object({
  query: z.string().trim().min(2).max(200),
  k: z.number().int().min(1).max(8).default(5),
  categories: z.array(z.enum(KNOWLEDGE_CATEGORIES)).max(5).optional(),
});
export type SearchKnowledgeInput = z.infer<typeof searchKnowledgeInput>;

/** Read-only: hybrid search over the knowledge base. */
export function searchKnowledgeTool(
  retriever: Retriever,
): ToolDefinition<SearchKnowledgeInput, SearchResult> {
  return {
    name: "searchKnowledge",
    description: "Hybrid (BM25 + embeddings) search over the product knowledge base.",
    permission: "read",
    inputSchema: searchKnowledgeInput,
    execute: (input) => retriever.search(input.query, { k: input.k, categories: input.categories }),
    summarize: (o) =>
      `${o.results.length} chunks, ${o.mode}${o.fallbackReason ? " (fallback)" : ""}`,
  };
}

let factCache: FactTable | null = null;
export function loadFactTable(): FactTable {
  factCache ??= factTableSchema.parse(
    JSON.parse(readFileSync(path.join(process.cwd(), "knowledge", "facts.json"), "utf8")),
  );
  return factCache;
}

/** Read-only: the machine-readable fact table used by layer-3 checks. */
export function getFactTableTool(
  load: () => FactTable = loadFactTable,
): ToolDefinition<Record<string, never>, FactTable> {
  return {
    name: "getFactTable",
    description: "Returns knowledge/facts.json (verified AirPods 5 facts).",
    permission: "read",
    inputSchema: z.object({}).strict() as z.ZodType<Record<string, never>>,
    execute: async () => load(),
    summarize: (o) => `facts v${o.version}`,
  };
}
