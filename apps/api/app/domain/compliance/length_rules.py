"""Layer 3d: output length against the marketer's word target.

The target applies to the email body and the Instagram caption. The allowed
range is the target +/- 30%, with the upper bound capped by the channel's
maximum, whichever is smaller. Push has no word target: it is governed only by
its 90-character limit in channel_rules and never fails for being short.
"""

from __future__ import annotations

from dataclasses import dataclass

from app.domain.compliance.text import word_count
from app.domain.models import Channel, ChannelCopy, EmailCopy, InstagramCopy, Violation

TOLERANCE_PERCENT = 30
# Channel maximums in words. Assumptions, not platform facts: a long-form
# marketing email rarely needs more than ~500 words; ~300 words is a
# conservative word equivalent of Instagram's 2,200-character caption limit.
CHANNEL_MAX_WORDS: dict[Channel, int] = {"email": 500, "instagram": 300}
MEASURED_FIELD: dict[Channel, str] = {"email": "Email body", "instagram": "Instagram caption"}


@dataclass(frozen=True)
class WordRange:
    minimum: int
    maximum: int


def word_range(channel: Channel, target: int) -> WordRange | None:
    """Allowed word range for a channel, or None when the target does not apply."""
    cap = CHANNEL_MAX_WORDS.get(channel)
    if cap is None:
        return None
    upper = min(target * (100 + TOLERANCE_PERCENT) // 100, cap)
    lower = -(-target * (100 - TOLERANCE_PERCENT) // 100)  # ceiling division
    return WordRange(minimum=min(lower, upper), maximum=upper)


def _measured(copy: ChannelCopy) -> tuple[Channel, str] | None:
    if isinstance(copy, EmailCopy):
        return "email", copy.body
    if isinstance(copy, InstagramCopy):
        return "instagram", copy.caption
    return None


def check_length(copy: ChannelCopy, target: int) -> list[Violation]:
    measured = _measured(copy)
    if measured is None:
        return []
    channel, text = measured
    allowed = word_range(channel, target)
    if allowed is None:
        return []
    count = word_count(text)
    if allowed.minimum <= count <= allowed.maximum:
        return []
    rule = "length_below_target" if count < allowed.minimum else "length_above_target"
    message = (
        f"{MEASURED_FIELD[channel]} is {count} words; target {target} words allows "
        f"{allowed.minimum}-{allowed.maximum}"
    )
    return [Violation(rule=rule, severity="hard", message=message)]


def length_brief(channels: list[Channel], target: int) -> str:
    """One line per requested channel, for the Copywriter prompt."""
    lines = []
    for channel in channels:
        allowed = word_range(channel, target)
        if allowed is None:
            lines.append(f"{channel}: no word target; body <= 90 characters")
        else:
            lines.append(
                f"{channel} ({MEASURED_FIELD[channel].lower()}): about {target} words, "
                f"{allowed.minimum}-{allowed.maximum} accepted"
            )
    return "; ".join(lines)
