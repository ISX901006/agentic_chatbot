"""Text helpers shared by the compliance checks."""

from __future__ import annotations

import re

from app.domain.models import ChannelCopy, EmailCopy, InstagramCopy, PushCopy

_SENTENCE_SPLIT = re.compile(r"(?<=[.!?])\s+|\n+")
NUMBER = re.compile(r"(?<![A-Za-z#])\d+(?:\.\d+)?")


def copy_text(copy: ChannelCopy) -> str:
    """All customer-visible text of a variant, one field per line."""
    if isinstance(copy, EmailCopy):
        parts = [copy.subject, copy.preheader, copy.headline, copy.body, copy.cta]
    elif isinstance(copy, InstagramCopy):
        parts = [copy.caption, " ".join(copy.hashtags), copy.alt_text, copy.cta]
    elif isinstance(copy, PushCopy):
        parts = [copy.title, copy.body, copy.cta]
    return "\n".join(p for p in parts if p)


def sentences(text: str) -> list[str]:
    return [s.strip() for s in _SENTENCE_SPLIT.split(text) if s.strip()]


PRODUCT_NAME = re.compile(r"\bAirPods(?:\s+Pro)?\s+\d+\b", re.IGNORECASE)


def numbers_in(text: str) -> list[str]:
    """Numbers stated in copy, ignoring product names such as "AirPods 5"."""
    return NUMBER.findall(PRODUCT_NAME.sub("AirPods", text))


def word_count(text: str) -> int:
    """Whitespace-separated tokens that contain a letter or digit (dashes and
    bullets on their own are not words)."""
    return sum(1 for token in text.split() if any(ch.isalnum() for ch in token))
