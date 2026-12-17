from __future__ import annotations

from app.domain.facts import FactTable, load_fact_table
from app.domain.models import Citation, EvidencePack
from app.settings import get_settings


def facts() -> FactTable:
    return load_fact_table(get_settings().knowledge_dir / "facts.json")


def citation(chunk_id: str, excerpt: str) -> Citation:
    return Citation(
        chunk_id=chunk_id,
        doc_id=chunk_id.split("#")[0],
        title="T",
        category="product",
        excerpt=excerpt,
        source_url="https://support.apple.com/en-us/148760",
        keyword_score=1.0,
        semantic_score=None,
        fused_score=0.1,
    )


def evidence(*cites: Citation) -> EvidencePack:
    return EvidencePack(queries=["q"], citations=list(cites), key_facts=[], retrieval_mode="bm25")


BATTERY = citation(
    "airpods5-specs#battery",
    "With ANC on: up to 4 hours (USB-C) and up to 5 hours (Wireless Charging Case); "
    "up to 20 / 22 hours with the case. ANC off: up to 6 / 7 hours.",
)
PRICE = citation("airpods5-specs#models-and-price", "US$129 (USB-C) and US$149 (Wireless).")
