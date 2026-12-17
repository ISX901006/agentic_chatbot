import { Bm25Index } from "./bm25";
import { cosineSimilarity, reciprocalRankFusion } from "./fusion";
import type { Chunk, Embedder, Retriever, ScoredChunk, SearchOptions, SearchResult } from "./types";

export const DEFAULT_K = 5;
const CANDIDATES = 20;

export interface HybridRetrieverDeps {
  chunks: Chunk[];
  /** chunkId -> vector, only for chunks whose cached hash is current. */
  vectors: Map<string, number[]>;
  /** Null in Demo Mode: retrieval is BM25-only. */
  embedder: Embedder | null;
}

/**
 * Metadata filter -> BM25 + embedding cosine -> reciprocal rank fusion -> top-k.
 * Any embedding failure degrades to BM25-only and says why (shown in the trace).
 */
export class HybridRetriever implements Retriever {
  private readonly bm25: Bm25Index;
  private readonly byId: Map<string, Chunk>;

  constructor(private readonly deps: HybridRetrieverDeps) {
    this.bm25 = new Bm25Index(
      deps.chunks.map((c) => ({ id: c.id, text: `${c.title}\n${c.text}` })),
    );
    this.byId = new Map(deps.chunks.map((c) => [c.id, c]));
  }

  getChunk(id: string) {
    return this.byId.get(id);
  }

  async search(query: string, options: SearchOptions = {}): Promise<SearchResult> {
    const k = options.k ?? DEFAULT_K;
    const allowed = this.allowedIds(options);
    const keyword = this.bm25.search(query, allowed).slice(0, CANDIDATES);
    const semantic = await this.semanticRank(query, allowed);
    if (!semantic.ok) {
      return {
        results: this.toScored(
          keyword.map((r) => r.id),
          keyword,
          null,
          k,
        ),
        mode: "bm25",
        fallbackReason: semantic.reason,
      };
    }
    const fused = reciprocalRankFusion([
      keyword.map((r) => r.id),
      semantic.ranked.map((r) => r.id),
    ]);
    return {
      results: this.toScored(
        fused.map((f) => f.id),
        keyword,
        semantic.ranked,
        k,
        fused,
      ),
      mode: "hybrid",
      fallbackReason: null,
    };
  }

  private allowedIds(options: SearchOptions): Set<string> | undefined {
    if (!options.categories || options.categories.length === 0) return undefined;
    const cats = new Set(options.categories);
    return new Set(this.deps.chunks.filter((c) => cats.has(c.category)).map((c) => c.id));
  }

  private async semanticRank(query: string, allowed?: Set<string>) {
    if (!this.deps.embedder)
      return { ok: false as const, reason: "Demo Mode: no embedding provider configured" };
    if (this.deps.vectors.size === 0)
      return { ok: false as const, reason: "No cached embeddings (run npm run ingest)" };
    try {
      const [qv] = await this.deps.embedder.embed([query]);
      const ranked = [...this.deps.vectors.entries()]
        .filter(([id]) => (!allowed || allowed.has(id)) && this.byId.has(id))
        .map(([id, v]) => ({ id, score: cosineSimilarity(qv, v) }))
        .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
        .slice(0, CANDIDATES);
      return { ok: true as const, ranked };
    } catch (err) {
      return {
        ok: false as const,
        reason: `Embedding failed, BM25-only fallback: ${(err as Error).message}`,
      };
    }
  }

  private toScored(
    order: string[],
    keyword: { id: string; score: number }[],
    semantic: { id: string; score: number }[] | null,
    k: number,
    fused?: { id: string; score: number }[],
  ): ScoredChunk[] {
    const kw = new Map(keyword.map((r) => [r.id, r.score]));
    const sem = semantic ? new Map(semantic.map((r) => [r.id, r.score])) : null;
    const fz = fused ? new Map(fused.map((r) => [r.id, r.score])) : null;
    return order.slice(0, k).map((id, i) => ({
      chunk: this.byId.get(id) as Chunk,
      keywordScore: round(kw.get(id) ?? 0, 4),
      semanticScore: sem ? round(sem.get(id) ?? 0, 4) : null,
      fusedScore: round(fz ? (fz.get(id) ?? 0) : 1 / (60 + i + 1), 5),
    }));
  }
}

const round = (n: number, d: number) => Math.round(n * 10 ** d) / 10 ** d;
