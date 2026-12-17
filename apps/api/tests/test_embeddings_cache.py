from __future__ import annotations

from langchain_core.embeddings import DeterministicFakeEmbedding

from app.rag.chunker import Chunk
from app.rag.embeddings import EmbeddingEntry, EmbeddingFile, content_hash, stale_reason
from app.rag.retriever import to_document

CHUNK = Chunk(
    chunk_id="d#a",
    doc_id="d",
    title="T",
    heading="A",
    category="product",
    source_url="u",
    text="Battery up to 5 hours.",
)


def _file(text_hash: str, model: str = "m") -> EmbeddingFile:
    return EmbeddingFile(model=model, chunks={"d#a": EmbeddingEntry(hash=text_hash, vector=[0.1])})


def test_current_embeddings_are_usable() -> None:
    good = content_hash(to_document(CHUNK).page_content)
    assert stale_reason(_file(good), [CHUNK], "m") is None


def test_stale_or_missing_or_wrong_model_is_reported() -> None:
    good = content_hash(to_document(CHUNK).page_content)
    assert "stale" in (stale_reason(_file("old"), [CHUNK], "m") or "")
    assert "ingest" in (stale_reason(None, [CHUNK], "m") or "")
    assert "built with" in (stale_reason(_file(good, "other"), [CHUNK], "m") or "")


def test_fake_embedding_is_deterministic() -> None:
    emb = DeterministicFakeEmbedding(size=8)
    assert emb.embed_query("x") == emb.embed_query("x")
