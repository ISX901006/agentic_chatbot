"""Layer 2: grounding. Citation IDs must belong to this run's evidence pack,
and every number in the copy must be covered by a cited claim whose cited
chunk actually contains that number (100% numeric citation coverage)."""

from __future__ import annotations

import re

from app.domain.compliance.text import numbers_in
from app.domain.models import Claim, EvidencePack, Violation


def _contains_number(text: str, number: str) -> bool:
    return re.search(rf"(?<![\d.]){re.escape(number)}(?![\d]|\.\d)", text) is not None


def check_grounding(text: str, claims: list[Claim], evidence: EvidencePack) -> list[Violation]:
    excerpts = {c.chunk_id: c.excerpt for c in evidence.citations}
    out: list[Violation] = []
    for claim in claims:
        unknown = [cid for cid in claim.citations if cid not in excerpts]
        if unknown:
            msg = f"Cites chunks not in this run's evidence: {', '.join(unknown)}"
            out.append(
                Violation(rule="citation_unknown", severity="hard", message=msg, excerpt=claim.text)
            )
        if not claim.citations:
            out.append(
                Violation(
                    rule="citation_missing",
                    severity="hard",
                    message="Factual claim has no citation",
                    excerpt=claim.text,
                )
            )
    for number in dict.fromkeys(numbers_in(text)):
        supporting = [
            c
            for c in claims
            if _contains_number(c.text, number)
            and any(_contains_number(excerpts.get(cid, ""), number) for cid in c.citations)
        ]
        if not supporting:
            msg = f"Number '{number}' is not backed by a cited source containing it"
            out.append(
                Violation(rule="numeric_uncited", severity="hard", message=msg, excerpt=number)
            )
    return out
