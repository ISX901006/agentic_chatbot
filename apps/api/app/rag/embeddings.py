"""Precomputed-embedding cache (knowledge/embeddings.json).

Chunk vectors are computed once by `python -m app.rag.ingest` and committed
(vectors, not secrets). At runtime only the query is embedded, and repeated
queries hit an in-process cache: fewer API calls, less energy (Sustainability).
"""

from __future__ import annotations

import hashlib
import json
from pathlib import Path

from langchain_core.embeddings import Embeddings
from pydantic import BaseModel

from app.rag.chunker import Chunk
from app.rag.retriever import to_document

EMBEDDINGS_FILE = "embeddings.json"


class EmbeddingEntry(BaseModel):
    hash: str
    vector: list[float]


class EmbeddingFile(BaseModel):
    model: str
    chunks: dict[str, EmbeddingEntry]


def content_hash(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()[:16]


def load_embedding_file(knowledge_dir: Path) -> EmbeddingFile | None:
    path = knowledge_dir / EMBEDDINGS_FILE
    if not path.exists():
        return None
    return EmbeddingFile.model_validate(json.loads(path.read_text("utf-8")))


def stale_reason(file: EmbeddingFile | None, chunks: list[Chunk], model: str) -> str | None:
    """Why the cached vectors cannot be used, or None if they are current."""
    if file is None:
        return "No precomputed embeddings; run `python -m app.rag.ingest`"
    if file.model != model:
        return f"Embeddings were built with {file.model}, settings ask for {model}"
    for c in chunks:
        entry = file.chunks.get(c.chunk_id)
        if entry is None or entry.hash != content_hash(to_document(c).page_content):
            return f"Embeddings are stale for {c.chunk_id}; re-run ingest"
    return None


class CachedEmbeddings(Embeddings):
    """Serves document vectors from the file; delegates queries (memoised)."""

    def __init__(
        self, file: EmbeddingFile, chunks: list[Chunk], query_embedder: Embeddings
    ) -> None:
        by_text = {to_document(c).page_content: c.chunk_id for c in chunks}
        self._doc_vectors = {t: file.chunks[cid].vector for t, cid in by_text.items()}
        self._query_embedder = query_embedder
        self._query_cache: dict[str, list[float]] = {}

    def embed_documents(self, texts: list[str]) -> list[list[float]]:
        missing = [t for t in texts if t not in self._doc_vectors]
        if missing:
            computed = self._query_embedder.embed_documents(missing)
            self._doc_vectors.update(dict(zip(missing, computed, strict=True)))
        return [self._doc_vectors[t] for t in texts]

    def embed_query(self, text: str) -> list[float]:
        if text not in self._query_cache:
            self._query_cache[text] = self._query_embedder.embed_query(text)
        return self._query_cache[text]
