from __future__ import annotations

from app.rag.chunker import MAX_TOKENS, approx_tokens, chunk_markdown, load_chunks, slugify
from app.settings import get_settings

DOC = """---
id: demo-doc
title: Demo doc
category: product
source: test
sourceUrl: https://example.com
updatedAt: 2026-12-17
---

# Demo doc

Intro paragraph.

## Battery & Charging

Up to 5 hours.

## Design

Open-fit.
"""


def test_chunks_by_h2_with_stable_slug_ids() -> None:
    ids = [c.chunk_id for c in chunk_markdown(DOC)]
    assert ids == ["demo-doc#overview", "demo-doc#battery-charging", "demo-doc#design"]


def test_chunk_carries_metadata_and_excludes_h1() -> None:
    first = chunk_markdown(DOC)[0]
    assert first.category == "product"
    assert first.source_url == "https://example.com"
    assert "# Demo doc" not in first.text


def test_long_section_split_on_paragraphs_with_suffixed_ids() -> None:
    para = " ".join(["word"] * 200)
    doc = DOC.replace("Open-fit.", "\n\n".join([para] * 4))
    design = [c for c in chunk_markdown(doc) if c.heading == "Design"]
    assert [c.chunk_id for c in design][:2] == ["demo-doc#design", "demo-doc#design-2"]
    assert all(approx_tokens(c.text) <= MAX_TOKENS for c in design)


def test_slugify_is_stable() -> None:
    assert slugify("Models and price") == "models-and-price"
    assert slugify("FAQ: Can I swim?") == "faq-can-i-swim"


def test_real_knowledge_base_has_unique_ids_and_required_chunks() -> None:
    chunks = load_chunks(get_settings().knowledge_dir)
    ids = [c.chunk_id for c in chunks]
    assert len(ids) == len(set(ids))
    assert {"airpods5-specs#battery", "airpods5-specs#models-and-price"} <= set(ids)
    assert all(c.source_url for c in chunks)
