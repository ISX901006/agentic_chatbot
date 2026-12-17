import { chunkDocument } from "./chunker";
import { HybridRetriever } from "./hybrid-retriever";
import { chunkHash, loadEmbeddings, loadKnowledgeDocs } from "./loader";
import type { Chunk, Embedder } from "./types";

interface KnowledgeIndex {
  chunks: Chunk[];
  vectors: Map<string, number[]>;
}

let cached: KnowledgeIndex | null = null;

/**
 * In-memory index rebuilt once per server process (13 small docs: ~ms).
 * Vectors come from the committed embeddings cache; stale vectors (hash
 * mismatch) are ignored rather than trusted.
 */
export function getKnowledgeIndex(): KnowledgeIndex {
  if (cached) return cached;
  const chunks = loadKnowledgeDocs().flatMap((d) => chunkDocument(d));
  const file = loadEmbeddings();
  const vectors = new Map<string, number[]>();
  for (const c of chunks) {
    const entry = file?.chunks[c.id];
    if (entry && entry.hash === chunkHash(c)) vectors.set(c.id, entry.vector);
  }
  cached = { chunks, vectors };
  return cached;
}

export function createRetriever(embedder: Embedder | null): HybridRetriever {
  const { chunks, vectors } = getKnowledgeIndex();
  return new HybridRetriever({ chunks, vectors, embedder });
}
