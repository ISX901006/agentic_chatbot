"""Markdown chunker: one chunk per H2 section, stable IDs `doc-id#heading-slug`.

Text before the first H2 becomes `doc-id#overview`. Sections longer than
MAX_TOKENS (approximated as words * 1.3) are split on paragraph boundaries
into `...-2`, `...-3` so IDs stay stable while content is unchanged.
"""

from __future__ import annotations

import re
from pathlib import Path

import frontmatter
from pydantic import BaseModel

MAX_TOKENS = 500
_H2 = re.compile(r"^##\s+(.+?)\s*$", re.MULTILINE)


class DocMeta(BaseModel):
    id: str
    title: str
    category: str
    source: str
    source_url: str
    updated_at: str


class Chunk(BaseModel):
    chunk_id: str
    doc_id: str
    title: str
    heading: str
    category: str
    source_url: str
    text: str


def slugify(heading: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", heading.lower()).strip("-") or "section"


def approx_tokens(text: str) -> int:
    return round(len(text.split()) * 1.3)


def _split_long(text: str) -> list[str]:
    parts: list[str] = []
    current: list[str] = []
    for para in [p.strip() for p in text.split("\n\n") if p.strip()]:
        if current and approx_tokens("\n\n".join([*current, para])) > MAX_TOKENS:
            parts.append("\n\n".join(current))
            current = []
        current.append(para)
    if current:
        parts.append("\n\n".join(current))
    return parts


def _sections(body: str) -> list[tuple[str, str]]:
    matches = list(_H2.finditer(body))
    intro = body[: matches[0].start()] if matches else body
    intro = re.sub(r"^#\s+.*$", "", intro, flags=re.MULTILINE).strip()
    sections = [("Overview", intro)] if intro else []
    for i, m in enumerate(matches):
        end = matches[i + 1].start() if i + 1 < len(matches) else len(body)
        sections.append((m.group(1), body[m.end() : end].strip()))
    return [(h, t) for h, t in sections if t]


def parse_meta(raw: dict[str, object]) -> DocMeta:
    return DocMeta(
        id=str(raw["id"]),
        title=str(raw["title"]),
        category=str(raw["category"]),
        source=str(raw.get("source", "")),
        source_url=str(raw.get("sourceUrl", "")),
        updated_at=str(raw.get("updatedAt", "")),
    )


def chunk_markdown(markdown: str) -> list[Chunk]:
    post = frontmatter.loads(markdown)
    meta = parse_meta(dict(post.metadata))
    chunks: list[Chunk] = []
    for heading, text in _sections(post.content):
        base = f"{meta.id}#{slugify(heading)}"
        for i, part in enumerate(_split_long(text)):
            chunks.append(
                Chunk(
                    chunk_id=base if i == 0 else f"{base}-{i + 1}",
                    doc_id=meta.id,
                    title=meta.title,
                    heading=heading,
                    category=meta.category,
                    source_url=meta.source_url,
                    text=part,
                )
            )
    return chunks


def load_chunks(knowledge_dir: Path) -> list[Chunk]:
    files = sorted(knowledge_dir.glob("*.md"))
    return [c for f in files if f.name != "README.md" for c in chunk_markdown(f.read_text("utf-8"))]
