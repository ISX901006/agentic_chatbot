"""Structured-output schemas for LLM agents (internal; not API responses).

Kept flat (one optional object per channel, no discriminated unions) so the
JSON schema sent to the model is simple and robust.
"""

from __future__ import annotations

from pydantic import Field

from app.domain.models import CamelModel, Channel, Claim, KeyFact


class ResearchNotes(CamelModel):
    key_facts: list[KeyFact] = Field(
        max_length=8, description="Facts relevant to the brief, each citing chunk IDs."
    )


class EmailDraft(CamelModel):
    subject: str = Field(description="Max 60 characters.")
    preheader: str
    headline: str
    body: str = Field(description="Markdown allowed. No prices or numbers unless cited.")
    cta: str
    claims: list[Claim]


class InstagramDraft(CamelModel):
    caption: str = Field(description="First line is the hook.")
    hashtags: list[str] = Field(max_length=5)
    alt_text: str
    cta: str
    claims: list[Claim]


class PushDraft(CamelModel):
    title: str = Field(description="Max 40 characters.")
    body: str = Field(description="Max 90 characters.")
    cta: str
    claims: list[Claim]


class CopyDraft(CamelModel):
    email: EmailDraft | None = None
    instagram: InstagramDraft | None = None
    push: PushDraft | None = None

    def missing(self, channels: list[Channel]) -> list[Channel]:
        return [c for c in channels if getattr(self, c) is None]


class ChannelJudgement(CamelModel):
    channel: Channel
    brand_voice: float = Field(ge=1, le=5)
    audience_fit: float = Field(ge=1, le=5)
    clarity: float = Field(ge=1, le=5)
    reasons: list[str] = Field(min_length=1, max_length=3)


class JudgeReport(CamelModel):
    judgements: list[ChannelJudgement]
