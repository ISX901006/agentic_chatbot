"""Builds the process-wide knowledge index at startup (in-memory, rebuilt at
boot from knowledge/*.md; see ADR-001) and the fact table."""

from __future__ import annotations

import json
from functools import lru_cache
from typing import Any

from langchain_core.embeddings import Embeddings

from app.rag.chunker import Chunk, load_chunks
from app.rag.embeddings import CachedEmbeddings, load_embedding_file, stale_reason
from app.rag.retriever import HybridRetriever
from app.settings import Settings, get_settings


def build_retriever(
    chunks: list[Chunk], settings: Settings, query_embedder: Embeddings | None
) -> HybridRetriever:
    if settings.demo_mode or query_embedder is None:
        return HybridRetriever(chunks, None, "Demo Mode: BM25-only retrieval")
    file = load_embedding_file(settings.knowledge_dir)
    reason = stale_reason(file, chunks, settings.openai_embedding_model)
    if file is None or reason is not None:
        return HybridRetriever(chunks, None, reason)
    return HybridRetriever(chunks, CachedEmbeddings(file, chunks, query_embedder))


def _openai_embedder(settings: Settings) -> Embeddings | None:
    if settings.demo_mode:
        return None
    from langchain_openai import OpenAIEmbeddings

    return OpenAIEmbeddings(
        model=settings.openai_embedding_model, openai_api_key=settings.openai_api_key
    )


@lru_cache
def get_retriever() -> HybridRetriever:
    settings = get_settings()
    chunks = load_chunks(settings.knowledge_dir)
    return build_retriever(chunks, settings, _openai_embedder(settings))


@lru_cache
def get_fact_table() -> dict[str, Any]:
    path = get_settings().knowledge_dir / "facts.json"
    data: dict[str, Any] = json.loads(path.read_text("utf-8"))
    return data
