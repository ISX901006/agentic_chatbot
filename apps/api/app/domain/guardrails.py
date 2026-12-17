"""Input guardrails applied before any agent runs: the brief must not contain
personal data (we never collect or solicit it). Length is capped by the
Pydantic model (BRIEF_MAX_CHARS)."""

from __future__ import annotations

import re

PII_PATTERNS: dict[str, re.Pattern[str]] = {
    "email address": re.compile(r"[\w.+-]+@[\w-]+\.[\w.-]+"),
    "phone number": re.compile(r"(?:\+65[\s-]?)?\b[689]\d{3}[\s-]?\d{4}\b"),
    "NRIC/FIN": re.compile(r"\b[STFGM]\d{7}[A-Z]\b", re.IGNORECASE),
    "card number": re.compile(r"\b(?:\d[ -]?){13,16}\b"),
}


def find_pii(text: str) -> list[str]:
    return [label for label, pattern in PII_PATTERNS.items() if pattern.search(text)]
