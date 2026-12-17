"""Hybrid retriever: category filter -> BM25 + embedding cosine -> RRF -> top-k.

Built from LangChain parts (BM25Retriever, InMemoryVectorStore retriever,
EnsembleRetriever for weighted reciprocal rank fusion). A thin wrapper adds
what the UI and grounding checks need: stable chunk IDs plus the keyword,
semantic and fused score for every hit. Callers depend on the `Retriever`
protocol only, so pgvector can replace this later (ADR-001).
"""

from __future__ import annotations

import logging
from collections.abc import Sequence
from typing import Protocol

from langchain_classic.retrievers import EnsembleRetriever
from langchain_community.retrievers import BM25Retriever
from langchain_core.documents import Document
from langchain_core.embeddings import Embeddings
from langchain_core.runnables import RunnableLambda
from langchain_core.vectorstores import InMemoryVectorStore
from pydantic import BaseModel

from app.domain.models import RetrievalMode
from app.rag.chunker import Chunk
from app.rag.tokenize import tokenize

logger = logging.getLogger(__name__)
RRF_C = 60


class SearchHit(BaseModel):
    chunk: Chunk
    keyword_score: float
    semantic_score: float | None
    fused_score: float


class SearchResult(BaseModel):
    hits: list[SearchHit]
    mode: RetrievalMode
    fallback_reason: str | None = None


class Retriever(Protocol):
    @property
    def mode(self) -> RetrievalMode: ...

    @property
    def fallback_reason(self) -> str | None: ...

    def search(self, query: str, k: int = 5, category: str | None = None) -> SearchResult: ...

    def get_chunk(self, chunk_id: str) -> Chunk | None: ...


def to_document(chunk: Chunk) -> Document:
    content = f"{chunk.title} - {chunk.heading}\n{chunk.text}"
    return Document(
        page_content=content,
        id=chunk.chunk_id,
        metadata={"chunk_id": chunk.chunk_id, "category": chunk.category},
    )


def rrf_scores(rankings: Sequence[Sequence[str]], c: int = RRF_C) -> dict[str, float]:
    """Equal-weight reciprocal rank fusion, same formula EnsembleRetriever uses."""
    weight = 1 / len(rankings) if rankings else 0.0
    scores: dict[str, float] = {}
    for ranking in rankings:
        for rank, chunk_id in enumerate(ranking, start=1):
            scores[chunk_id] = scores.get(chunk_id, 0.0) + weight / (rank + c)
    return scores


class HybridRetriever:
    """BM25-only when `embeddings` is None; hybrid otherwise.

    BM25 statistics (IDF) come from the whole corpus; the category filter is
    applied to the ranked candidates, so small categories still score sensibly.
    """

    def __init__(
        self,
        chunks: list[Chunk],
        embeddings: Embeddings | None = None,
        fallback_reason: str | None = None,
    ) -> None:
        self._chunks = {c.chunk_id: c for c in chunks}
        self._docs = [to_document(c) for c in chunks]
        self._bm25 = BM25Retriever.from_documents(
            self._docs, k=len(self._docs), preprocess_func=tokenize
        )
        self._embeddings = embeddings
        self._fallback_reason = fallback_reason
        self._store: InMemoryVectorStore | None = None
        if embeddings is not None:
            self._store = InMemoryVectorStore(embedding=embeddings)
            self._store.add_documents(self._docs, ids=[d.metadata["chunk_id"] for d in self._docs])

    @property
    def mode(self) -> RetrievalMode:
        return "hybrid" if self._store is not None else "bm25"

    @property
    def fallback_reason(self) -> str | None:
        return self._fallback_reason

    def get_chunk(self, chunk_id: str) -> Chunk | None:
        return self._chunks.get(chunk_id)

    def _keyword(self, query: str, category: str | None) -> tuple[list[Document], dict[str, float]]:
        """Positive-score BM25 ranking within the category, plus raw scores."""
        raw = self._bm25.vectorizer.get_scores(tokenize(query))
        scores = {d.metadata["chunk_id"]: float(s) for d, s in zip(self._docs, raw, strict=True)}
        ranked = [
            d
            for d in self._bm25.invoke(query)
            if _in_category(d, category) and scores[d.metadata["chunk_id"]] > 0
        ]
        return ranked, scores

    def _semantic(self, query: str, category: str | None) -> dict[str, float]:
        assert self._store is not None and self._embeddings is not None
        vector = self._embeddings.embed_query(query)
        pairs = self._store.similarity_search_with_score_by_vector(
            vector, k=len(self._docs), filter=lambda d: _in_category(d, category)
        )
        return {d.metadata["chunk_id"]: float(score) for d, score in pairs}

    def search(self, query: str, k: int = 5, category: str | None = None) -> SearchResult:
        if not self._docs or not tokenize(query):
            return SearchResult(hits=[], mode=self.mode, fallback_reason=self._fallback_reason)
        ranked, keyword = self._keyword(query, category)
        if self._store is None:
            return self._bm25_only(ranked, keyword, k, self._fallback_reason)
        try:
            return self._hybrid(ranked, keyword, query, k, category)
        except Exception as exc:  # embedding/network failure -> visible fallback
            logger.warning("Embedding search failed, using BM25 only: %s", type(exc).__name__)
            reason = f"Embedding search failed ({type(exc).__name__}); BM25-only fallback"
            return self._bm25_only(ranked, keyword, k, reason)

    def _bm25_only(
        self, ranked: list[Document], keyword: dict[str, float], k: int, reason: str | None
    ) -> SearchResult:
        ids = [d.metadata["chunk_id"] for d in ranked]
        fused = rrf_scores([ids])
        hits = [self._hit(cid, keyword, None, fused) for cid in ids[:k]]
        return SearchResult(hits=hits, mode="bm25", fallback_reason=reason)

    def _hybrid(
        self,
        ranked: list[Document],
        keyword: dict[str, float],
        query: str,
        k: int,
        category: str | None,
    ) -> SearchResult:
        assert self._store is not None
        semantic = self._semantic(query, category)
        vector_retriever = self._store.as_retriever(
            search_kwargs={"k": max(k * 2, 8), "filter": lambda d: _in_category(d, category)}
        )
        keyword_retriever: RunnableLambda[str, list[Document]] = RunnableLambda(lambda _q: ranked)
        ensemble = EnsembleRetriever(
            retrievers=[keyword_retriever, vector_retriever],
            weights=[0.5, 0.5],
            c=RRF_C,
            id_key="chunk_id",
        )
        vec_rank = [d.metadata["chunk_id"] for d in vector_retriever.invoke(query)]
        fused = rrf_scores([[d.metadata["chunk_id"] for d in ranked], vec_rank])
        ordered = [d.metadata["chunk_id"] for d in ensemble.invoke(query)]
        hits = [self._hit(cid, keyword, semantic.get(cid), fused) for cid in ordered[:k]]
        return SearchResult(hits=hits, mode="hybrid", fallback_reason=None)

    def _hit(
        self,
        chunk_id: str,
        keyword: dict[str, float],
        semantic: float | None,
        fused: dict[str, float],
    ) -> SearchHit:
        return SearchHit(
            chunk=self._chunks[chunk_id],
            keyword_score=round(keyword.get(chunk_id, 0.0), 4),
            semantic_score=None if semantic is None else round(semantic, 4),
            fused_score=round(fused.get(chunk_id, 0.0), 5),
        )


def _in_category(doc: Document, category: str | None) -> bool:
    return category is None or doc.metadata.get("category") == category
