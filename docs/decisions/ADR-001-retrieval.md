# ADR-001: Hybrid retrieval (BM25 + embeddings, RRF) with an in-memory index

- Status: accepted (2026-12-17)
- Context: the agent must ground every factual claim in a retrieved chunk, and the
  UI must show *why* a chunk was retrieved. The corpus is small (13 docs, ~60
  chunks). The app must work with no API key (Demo Mode) and deploy on a free tier.

## Decision

- Chunk markdown by H2 heading (`app/rag/chunker.py`), stable IDs `doc-id#heading-slug`,
  long sections split on paragraphs (~500 tokens max) into `-2`, `-3`.
- Keyword: LangChain `BM25Retriever` (rank-bm25 Okapi) built over the whole corpus,
  with our tokenizer (`app/rag/tokenize.py`: lowercase, stop words, plural stemming).
  The category filter is applied after scoring so IDF stays meaningful.
- Semantic: `InMemoryVectorStore` over vectors precomputed by
  `python -m app.rag.ingest` into `knowledge/embeddings.json` (content-hashed; stale
  vectors are detected and disable hybrid mode with a visible reason).
- Fusion: LangChain `EnsembleRetriever` (weighted reciprocal rank fusion, c=60, equal
  weights). Our wrapper (`app/rag/retriever.py`) recomputes the same RRF formula to
  expose keyword, semantic and fused scores per hit for the trace UI.
- Fallback: Demo Mode, missing/stale vectors or an embedding error -> BM25-only, and the
  reason is stored in the evidence pack (`fallbackReason`) and shown in the UI.
- Index lives in memory, rebuilt at boot (<100 ms). No `KnowledgeChunk` table.

## Alternatives considered

- Pure vector search: weak on exact tokens that matter here (IP57, H2, "5.3", prices).
- Pure BM25: misses paraphrases ("commute" vs "MRT"); kept as the Demo/fallback path.
- pgvector now: extra infra for 60 chunks. Callers depend on the `Retriever` protocol,
  so a pgvector implementation can replace `HybridRetriever` without touching agents.

## Consequences

- Query embeddings cost one small API call per research query (memoised in-process).
- Rebuild on every boot is fine at this scale; at thousands of docs move to pgvector.
