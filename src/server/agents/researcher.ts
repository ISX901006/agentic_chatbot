import type { FactTable } from "@/domain/facts";
import {
  researcherOutputSchema,
  type Citation,
  type EvidencePack,
  type KeyFact,
  type Plan,
} from "@/domain/plan";
import type { ToolCallRecord, ValidationLayerResult } from "@/domain/run";
import type { LlmProvider } from "@/server/providers/llm";
import type { SearchResult } from "@/server/rag/types";
import type { ToolContext, ToolInvoker } from "@/server/tools/registry";
import type { EvidenceChunk } from "./contracts";
import { renderBrief, renderDocuments, SYSTEM_BASE } from "./prompts";
import { generateValidated, SchemaValidationError } from "./structured";
import type { AgentResult } from "./types";

export const RESEARCH_TOOLS = ["searchKnowledge", "getFactTable"];
/** Always retrieve core spec chunks so copy can be grounded whatever the plan asked. */
export const BASELINE_QUERY = "AirPods 5 battery hours models price quick charge";
const MAX_EVIDENCE = 16;

interface Gathered {
  citations: Citation[];
  chunks: EvidenceChunk[];
  mode: EvidencePack["retrievalMode"];
  fallbackReason: string | null;
}

async function gather(
  tools: ToolInvoker,
  queries: string[],
  ctx: ToolContext,
  records: ToolCallRecord[],
): Promise<Gathered> {
  const best = new Map<string, { citation: Citation; text: string }>();
  let mode: Gathered["mode"] = "hybrid";
  let fallbackReason: string | null = null;
  const pinned = new Set<string>();
  const calls = [
    ...queries.map((q) => ({ query: q, k: 4 })),
    { query: BASELINE_QUERY, k: 6, categories: ["product"] },
  ];
  for (const input of calls) {
    const { output, record } = await tools.invoke<SearchResult>("searchKnowledge", input, ctx);
    records.push(record);
    if (output.mode === "bm25")
      [mode, fallbackReason] = ["bm25", fallbackReason ?? output.fallbackReason];
    if (input.query === BASELINE_QUERY) output.results.forEach((r) => pinned.add(r.chunk.id));
    for (const r of output.results) {
      const prev = best.get(r.chunk.id);
      if (prev && prev.citation.fusedScore >= r.fusedScore) continue;
      best.set(r.chunk.id, {
        text: r.chunk.text,
        citation: {
          chunkId: r.chunk.id,
          docId: r.chunk.docId,
          title: r.chunk.title,
          category: r.chunk.category,
          excerpt: r.chunk.text.slice(0, 220),
          sourceUrl: r.chunk.sourceUrl,
          keywordScore: r.keywordScore,
          semanticScore: r.semanticScore,
          fusedScore: r.fusedScore,
        },
      });
    }
  }
  // Baseline spec chunks are pinned so core facts are always citable; the rest are ranked by fused score.
  const ranked = [...best.values()].sort(
    (a, b) =>
      Number(pinned.has(b.citation.chunkId)) - Number(pinned.has(a.citation.chunkId)) ||
      b.citation.fusedScore - a.citation.fusedScore,
  );
  const top = ranked.slice(0, MAX_EVIDENCE);
  return {
    citations: top.map((t) => t.citation),
    chunks: top.map((t) => ({ id: t.citation.chunkId, title: t.citation.title, text: t.text })),
    mode,
    fallbackReason,
  };
}

function groundKeyFacts(
  facts: KeyFact[],
  ids: Set<string>,
): { kept: KeyFact[]; layer: ValidationLayerResult } {
  const kept = facts.filter((f) => f.citations.every((c) => ids.has(c)));
  const dropped = facts.length - kept.length;
  return {
    kept,
    layer: {
      layer: 2,
      name: "Grounding",
      status: dropped ? "warn" : "pass",
      details: [
        `${kept.length}/${facts.length} key facts cite retrieved chunks${dropped ? `; ${dropped} dropped` : ""}`,
      ],
    },
  };
}

/** Researcher (LLM + read-only tools): queries -> evidence pack with citations and key facts. */
export async function runResearcher(
  deps: { llm: LlmProvider; tools: ToolInvoker },
  input: { goal: string; plan: Plan },
  ctx: ToolContext,
): Promise<AgentResult<EvidencePack>> {
  const records: ToolCallRecord[] = [];
  const { output: facts, record } = await deps.tools.invoke<FactTable>("getFactTable", {}, ctx);
  records.push(record);
  const g = await gather(deps.tools, input.plan.researchQueries, ctx, records);
  const prompt = `${renderBrief(input.goal)}\n${renderDocuments(g.chunks)}\nFact table: ${JSON.stringify(facts.models)}\nExtract up to 10 key facts relevant to the brief. Return JSON: {"keyFacts": [{"statement": string, "citations": [document id, ...]}]}`;
  const researchInput = {
    goal: input.goal,
    queries: input.plan.researchQueries,
    chunks: g.chunks,
    facts,
  };
  let keyFacts: KeyFact[] = [];
  let layer1: ValidationLayerResult;
  try {
    const r = await generateValidated(
      deps.llm,
      { task: "research", system: SYSTEM_BASE, prompt, input: researchInput, signal: ctx.signal },
      researcherOutputSchema,
    );
    keyFacts = r.data.keyFacts;
    layer1 = r.layer;
  } catch (err) {
    if (!(err instanceof SchemaValidationError)) throw err;
    layer1 = {
      layer: 1,
      name: "Schema",
      status: "fail",
      details: [err.message, "Continuing with retrieved chunks only"],
    };
  }
  const grounded = groundKeyFacts(keyFacts, new Set(g.chunks.map((c) => c.id)));
  return {
    output: {
      queries: [...input.plan.researchQueries, BASELINE_QUERY],
      citations: g.citations,
      keyFacts: grounded.kept,
      retrievalMode: g.mode,
      fallbackReason: g.fallbackReason,
    },
    toolCalls: records,
    validation: [layer1, grounded.layer],
    usage: [],
  };
}

/** The chunk texts the copywriter may cite (the run's evidence pack). */
export function evidenceChunks(
  pack: EvidencePack,
  lookup: (id: string) => { text: string } | undefined,
): EvidenceChunk[] {
  return pack.citations.map((c) => ({
    id: c.chunkId,
    title: c.title,
    text: lookup(c.chunkId)?.text ?? c.excerpt,
  }));
}
