"""Layer 3c: channel format rules."""

from __future__ import annotations

from app.domain.models import ChannelCopy, EmailCopy, InstagramCopy, PushCopy, Violation

PUSH_MAX_CHARS = 90
PUSH_TITLE_MAX_CHARS = 40
EMAIL_SUBJECT_MAX_CHARS = 60
INSTAGRAM_HOOK_MAX_CHARS = 125
INSTAGRAM_MAX_HASHTAGS = 5


def _v(rule: str, message: str, hard: bool = True, excerpt: str | None = None) -> Violation:
    return Violation(
        rule=rule, severity="hard" if hard else "soft", message=message, excerpt=excerpt
    )


def _email(copy: EmailCopy) -> list[Violation]:
    out: list[Violation] = []
    if len(copy.subject) > EMAIL_SUBJECT_MAX_CHARS:
        msg = f"Email subject is {len(copy.subject)} chars (max {EMAIL_SUBJECT_MAX_CHARS})"
        out.append(_v("email_subject_length", msg, excerpt=copy.subject))
    if not copy.subject.strip():
        out.append(_v("email_subject_missing", "Email subject is required"))
    return out


def _instagram(copy: InstagramCopy) -> list[Violation]:
    out: list[Violation] = []
    hook = copy.caption.strip().split("\n", 1)[0].strip() if copy.caption.strip() else ""
    if not hook or hook.startswith(("#", "http")):
        out.append(_v("instagram_hook", "Caption must open with a hook line"))
    elif len(hook) > INSTAGRAM_HOOK_MAX_CHARS:
        msg = f"Hook line is {len(hook)} chars (max {INSTAGRAM_HOOK_MAX_CHARS})"
        out.append(_v("instagram_hook", msg, excerpt=hook))
    if len(copy.hashtags) > INSTAGRAM_MAX_HASHTAGS:
        msg = f"{len(copy.hashtags)} hashtags (keep to {INSTAGRAM_MAX_HASHTAGS} or fewer)"
        out.append(_v("instagram_hashtags", msg, hard=False))
    if not copy.alt_text.strip():
        out.append(_v("instagram_alt_text", "Alt text is required for accessibility"))
    return out


def _push(copy: PushCopy) -> list[Violation]:
    out: list[Violation] = []
    if len(copy.body) > PUSH_MAX_CHARS:
        msg = f"Push body is {len(copy.body)} chars (max {PUSH_MAX_CHARS})"
        out.append(_v("push_length", msg, excerpt=copy.body))
    if len(copy.title) > PUSH_TITLE_MAX_CHARS:
        msg = f"Push title is {len(copy.title)} chars (keep to {PUSH_TITLE_MAX_CHARS})"
        out.append(_v("push_title_length", msg, hard=False, excerpt=copy.title))
    return out


def check_channel_rules(copy: ChannelCopy) -> list[Violation]:
    out = [] if copy.cta.strip() else [_v("cta_missing", "A call to action is required")]
    if isinstance(copy, EmailCopy):
        out += _email(copy)
    elif isinstance(copy, InstagramCopy):
        out += _instagram(copy)
    else:
        out += _push(copy)
    return out
