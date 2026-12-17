"""Length fitting for the Demo Mode copy builders.

The mock is not an LLM, so it meets the marketer's word target by choosing
sentences: cited fact sentences first (in priority order, each with its claim),
then neutral filler sentences until the length rule's range is reached.
Fillers contain no numbers, specs or comparative claims, so they never need a
citation and never trip the fact or banned-claim checks.
"""

from __future__ import annotations

from dataclasses import dataclass, field

from app.domain.compliance.length_rules import word_range
from app.domain.compliance.text import word_count
from app.domain.models import Channel, Claim

FILLERS: tuple[str, ...] = (
    "Picture the doors closing, the carriage settling into its rhythm, and your playlist taking centre stage.",
    "Whether you are heading to the office, a lecture or a family visit, the ride can feel like yours.",
    "Switch between your podcast and a quick call without fumbling for anything in your bag.",
    "The open-fit shape is designed to sit lightly, so longer journeys stay comfortable.",
    "When the announcement for your stop comes on, it is easy to tune back into the world around you.",
    "Make the walk from the platform to your desk part of the routine you enjoy.",
    "Every commute looks different, and the way you listen should fit yours.",
    "Some days call for a focused playlist, other days for a calm podcast or simply a little quiet.",
    "Take a moment to compare both models and choose the case that suits how you charge.",
    "If you prefer wireless charging, the Wireless Charging Case model keeps things simple at your desk.",
    "If a single USB-C cable already powers your day, the USB-C Charging Case model may be all you need.",
    "Share the moment with friends and family by swapping recommendations for the ride home.",
    "Gatherings with friends and family bring plenty of conversation, and your music can wait in the case.",
    "Settle in for the journey, press play and let the city slip by outside the window.",
    "Use the time between stations to catch up on an audiobook chapter or a language lesson.",
    "Find a quieter corner of your day, even on a busy line during the evening rush.",
    "Small rituals like a favourite album on the way home can make a long day feel lighter.",
    "Explore the features at your own pace and decide what matters most to you.",
    "Accessibility settings on your device let you adjust how audio works for you.",
    "Check the full product details before you buy so you know exactly what each model includes.",
    "Whatever your plans this season, a calmer ride can be a welcome start to the day.",
    "Visit the product page to read the specifications and compare the two cases side by side.",
    "Your commute, your soundtrack, your pace.",
)


@dataclass(frozen=True)
class FactUnit:
    """Sentences that stand or fall together, with the claim that covers them."""

    sentences: tuple[str, ...]
    claim: Claim | None = None


@dataclass
class Fitted:
    sentences: list[str] = field(default_factory=list)
    claims: list[Claim] = field(default_factory=list)


def fit_to_target(
    channel: Channel, target: int, facts: list[FactUnit], already_used: int = 0
) -> Fitted:
    """Choose sentences so `already_used` + chosen words land in the allowed range."""
    allowed = word_range(channel, target)
    if allowed is None:
        raise ValueError(f"No word target applies to {channel}")
    out, count = Fitted(), already_used
    for unit in facts:
        words = sum(word_count(s) for s in unit.sentences)
        if count + words <= allowed.maximum:
            out.sentences.extend(unit.sentences)
            out.claims.extend([unit.claim] if unit.claim else [])
            count += words
    for sentence in FILLERS:
        if count >= allowed.minimum:
            break
        words = word_count(sentence)
        if count + words <= allowed.maximum:
            out.sentences.append(sentence)
            count += words
    return out


def paragraphs(sentences: list[str], per_paragraph: int = 3) -> str:
    groups = [sentences[i : i + per_paragraph] for i in range(0, len(sentences), per_paragraph)]
    return "\n\n".join(" ".join(g) for g in groups)
