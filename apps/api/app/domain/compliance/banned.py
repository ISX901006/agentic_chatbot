"""Layer 3b: banned claims and inclusive-language rules (deterministic).

Covers: medical / hearing-aid claims, unsupported superlatives, competitor
mentions, swimming / waterproof claims, dark patterns (fake urgency,
scarcity, reviews), implied endorsement, PII solicitation, and exclusionary
or stereotyping language (Fairness).
"""

from __future__ import annotations

import re
from dataclasses import dataclass

from app.domain.compliance.text import sentences
from app.domain.models import Violation


@dataclass(frozen=True)
class BannedRule:
    rule: str
    severity: str
    message: str
    pattern: re.Pattern[str]
    negation_aware: bool = False  # skip disclaimers and negated matches ("not endorsed by")


def _rx(*phrases: str) -> re.Pattern[str]:
    return re.compile(r"\b(?:" + "|".join(phrases) + r")\b", re.IGNORECASE)


BANNED_RULES: tuple[BannedRule, ...] = (
    BannedRule(
        "medical_claim",
        "hard",
        "Medical or hearing-health claims are not allowed",
        _rx(
            r"hearing aids?",
            r"hearing protection",
            r"improves? (?:your )?hearing",
            r"tinnitus",
            r"cures?",
            r"treats?",
            r"medical(?:ly)?",
            r"clinically",
        ),
    ),
    BannedRule(
        "unsupported_superlative",
        "hard",
        "Unsupported superlative",
        _rx(
            r"best[\w\s]{0,20}ever",
            r"world'?s best",
            r"number one",
            r"#1",
            r"perfect",
            r"unbeatable",
            r"best on the market",
            r"ultimate",
        ),
    ),
    BannedRule(
        "competitor_mention",
        "hard",
        "Do not mention or disparage competitors",
        _rx(
            r"samsung",
            r"galaxy buds",
            r"sony",
            r"bose",
            r"sennheiser",
            r"jabra",
            r"beats",
            r"android earbuds",
            r"other brands?",
        ),
    ),
    BannedRule(
        "water_claim",
        "hard",
        "IP57 is not waterproof and not for swimming",
        _rx(r"waterproof", r"swim(?:ming)?", r"underwater", r"shower"),
    ),
    BannedRule(
        "dark_pattern",
        "hard",
        "No fake urgency, scarcity or reviews",
        _rx(
            r"only \d+ left",
            r"last chance",
            r"hurry",
            r"selling out",
            r"sold out",
            r"limited stock",
            r"ends tonight",
            r"act now",
            r"don'?t miss out",
            r"\d(?:\.\d)? stars?",
            r"customers (?:say|love)",
            r"rated",
            r"reviews?",
        ),
    ),
    BannedRule(
        "implied_endorsement",
        "hard",
        "Do not imply endorsement",
        _rx(
            r"endorsed by",
            r"approved by apple",
            r"apple[- ]approved",
            r"sponsored by apple",
            r"apple recommends",
            r"official partner",
            r"official apple",
            r"apple'?s official",
            r"in partnership with apple",
            r"partnered with apple",
        ),
        negation_aware=True,
    ),
    BannedRule(
        "pii_solicitation",
        "hard",
        "Copy must not ask for personal data",
        _rx(
            r"(?:send|share|reply with|give us|enter) your (?:phone|number|address|nric|ic|"
            r"email|birthday|password|card)"
        ),
    ),
    BannedRule(
        "exclusionary_language",
        "hard",
        "Stereotyping or exclusionary language",
        _rx(
            r"boomers?",
            r"old people",
            r"for men only",
            r"for women only",
            r"girly",
            r"manly",
            r"real men",
            r"like a girl",
            r"even (?:your )?(?:mum|mom|grandma|grandpa)",
            r"poor people",
            r"cheapskates?",
            r"foreigners",
        ),
    ),
    BannedRule(
        "inclusive_language",
        "soft",
        "Prefer inclusive wording",
        _rx(r"guys", r"ladies", r"gents", r"you people"),
    ),
)


# A disclaimer sentence ("Unofficial ... not affiliated with or endorsed by Apple")
# is required copy, not a claim; a negation shortly before a match also cancels it.
DISCLAIMER = re.compile(
    r"\b(?:unofficial|not affiliated|not endorsed|no affiliation|not sponsored|independent of)\b",
    re.IGNORECASE,
)
NEGATION = re.compile(r"\b(?:not|never|no|nor|neither|without)\b", re.IGNORECASE)
NEGATION_WINDOW_WORDS = 4


def _negated(sentence: str, start: int) -> bool:
    preceding = sentence[:start].split()[-NEGATION_WINDOW_WORDS:]
    return NEGATION.search(" ".join(preceding)) is not None


def _positive_match(rule: BannedRule, text: str) -> re.Match[str] | None:
    """First match that is not inside a disclaimer sentence and not negated."""
    if not rule.negation_aware:
        return rule.pattern.search(text)
    for sentence in sentences(text):
        if DISCLAIMER.search(sentence):
            continue
        for m in rule.pattern.finditer(sentence):
            if not _negated(sentence, m.start()):
                return m
    return None


def check_banned(text: str) -> list[Violation]:
    out: list[Violation] = []
    for rule in BANNED_RULES:
        m = _positive_match(rule, text)
        if m:
            severity = "hard" if rule.severity == "hard" else "soft"
            out.append(
                Violation(
                    rule=rule.rule, severity=severity, message=rule.message, excerpt=m.group(0)
                )
            )
    return out
