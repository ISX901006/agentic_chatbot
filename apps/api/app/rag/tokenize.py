"""Shared tokenizer for BM25: lowercase, alphanumerics (keeps 5.3, ip57),
stop-word removal and a tiny plural stemmer so 'hours' matches 'hour'."""

from __future__ import annotations

import re

_TOKEN = re.compile(r"[a-z0-9]+(?:\.[0-9]+)?")
STOP_WORDS = frozenset(
    "a an and are as at be by for from has have in is it its of on or that the this to "
    "with you your we our not can will".split()
)


def stem(token: str) -> str:
    if len(token) > 3 and token.endswith("ies"):
        return token[:-3] + "y"
    if len(token) > 3 and token.endswith("s") and not token.endswith("ss"):
        return token[:-1]
    return token


def tokenize(text: str) -> list[str]:
    return [stem(t) for t in _TOKEN.findall(text.lower()) if t not in STOP_WORDS]
