from __future__ import annotations

from langchain_core.embeddings import DeterministicFakeEmbedding, Embeddings

from app.rag.chunker import Chunk
from app.rag.retriever import HybridRetriever, rrf_scores
from app.rag.tokenize import tokenize


def _chunk(cid: str, text: str, category: str = "product") -> Chunk:
    return Chunk(
        chunk_id=cid,
        doc_id=cid.split("#")[0],
        title="T",
        heading=cid,
        category=category,
        source_url="https://example.com",
        text=text,
    )


CHUNKS = [
    _chunk("specs#battery", "Battery: up to 5 hours of listening with ANC on, 22 hours with case."),
    _chunk("specs#design", "Open-fit tipless design, IP57 dust sweat and water resistant."),
    _chunk("persona#mrt", "MRT commuters want noise cancellation on crowded trains.", "audience"),
]


def test_tokenizer_stems_plurals_and_keeps_versions() -> None:
    assert tokenize("Hours of batteries on Bluetooth 5.3") == [
        "hour",
        "battery",
        "bluetooth",
        "5.3",
    ]


def test_bm25_ranks_most_relevant_chunk_first_and_drops_zero_scores() -> None:
    result = HybridRetriever(CHUNKS).search("battery hours", k=5)
    assert result.mode == "bm25"
    assert [h.chunk.chunk_id for h in result.hits] == ["specs#battery"]
    assert result.hits[0].keyword_score > 0
    assert result.hits[0].semantic_score is None


def test_category_filter_restricts_candidates() -> None:
    result = HybridRetriever(CHUNKS).search("noise cancellation", k=5, category="audience")
    assert {h.chunk.category for h in result.hits} == {"audience"}


def test_rrf_rewards_agreement_between_rankers() -> None:
    scores = rrf_scores([["a", "b", "c"], ["b", "a", "d"]])
    assert scores["a"] == scores["b"] > scores["c"] == scores["d"]
    ordered = sorted(scores, key=lambda k: -scores[k])
    assert set(ordered[:2]) == {"a", "b"}


def test_hybrid_mode_returns_both_scores_and_fused_order() -> None:
    retriever = HybridRetriever(CHUNKS, DeterministicFakeEmbedding(size=32))
    result = retriever.search("battery hours", k=3)
    assert result.mode == "hybrid"
    assert result.hits[0].chunk.chunk_id == "specs#battery"
    assert all(h.semantic_score is not None for h in result.hits)
    fused = [h.fused_score for h in result.hits]
    assert fused == sorted(fused, reverse=True)


class _BrokenEmbeddings(Embeddings):
    def __init__(self) -> None:
        self.ready = False

    def embed_documents(self, texts: list[str]) -> list[list[float]]:
        return [[1.0, 0.0] for _ in texts]

    def embed_query(self, text: str) -> list[float]:
        raise ConnectionError("network down")


def test_embedding_failure_falls_back_to_bm25_and_flags_reason() -> None:
    result = HybridRetriever(CHUNKS, _BrokenEmbeddings()).search("battery hours", k=3)
    assert result.mode == "bm25"
    assert result.fallback_reason is not None
    assert "ConnectionError" in result.fallback_reason
    assert result.hits[0].chunk.chunk_id == "specs#battery"


def test_demo_mode_reason_is_reported() -> None:
    result = HybridRetriever(CHUNKS, None, "Demo Mode: BM25-only retrieval").search("battery")
    assert result.fallback_reason == "Demo Mode: BM25-only retrieval"
