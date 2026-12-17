import { z } from "zod";

export const KNOWLEDGE_CATEGORIES = [
  "company",
  "brand",
  "product",
  "audience",
  "channel",
  "seasonal",
  "policy",
  "sustainability",
  "faq",
] as const;
export type KnowledgeCategory = (typeof KNOWLEDGE_CATEGORIES)[number];

export const frontmatterSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  title: z.string().min(1),
  category: z.enum(KNOWLEDGE_CATEGORIES),
  source: z.string().min(1),
  sourceUrl: z.url(),
  updatedAt: z
    .union([z.string(), z.date()])
    .transform((v) => (v instanceof Date ? v.toISOString().slice(0, 10) : v)),
});
export type DocMeta = z.infer<typeof frontmatterSchema>;

export interface KnowledgeDoc {
  meta: DocMeta;
  body: string;
}

export interface Chunk {
  id: string; // stable: `${docId}#${headingSlug}`
  docId: string;
  title: string; // "Doc title — Heading"
  heading: string;
  category: KnowledgeCategory;
  sourceUrl: string;
  text: string;
  tokenEstimate: number;
}

export interface ScoredChunk {
  chunk: Chunk;
  keywordScore: number;
  semanticScore: number | null;
  fusedScore: number;
}

export interface SearchOptions {
  k?: number;
  categories?: KnowledgeCategory[];
}

export interface SearchResult {
  results: ScoredChunk[];
  mode: "hybrid" | "bm25";
  fallbackReason: string | null;
}

/** Swappable retrieval port (pgvector can implement this later; see ADR-001). */
export interface Retriever {
  search(query: string, options?: SearchOptions): Promise<SearchResult>;
  getChunk(id: string): Chunk | undefined;
}

/** Embedding port so retrieval does not depend on a specific provider. */
export interface Embedder {
  readonly model: string;
  embed(texts: string[], signal?: AbortSignal): Promise<number[][]>;
}
