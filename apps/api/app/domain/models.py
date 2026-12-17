"""Pydantic models for every API boundary.

These are the source of truth for the HTTP contract (exposed via OpenAPI at
/openapi.json). The web app mirrors them in apps/web/src/lib/contracts/*.ts and
Zod-validates every response at runtime. JSON uses camelCase.
"""

from __future__ import annotations

from typing import Annotated, Any, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator
from pydantic.alias_generators import to_camel

BRIEF_MIN_CHARS = 20
BRIEF_MAX_CHARS = 1200

Channel = Literal["email", "instagram", "push"]
CHANNELS: tuple[Channel, ...] = ("email", "instagram", "push")
AudienceId = Literal["mrt-commuter", "student", "young-professional", "fitness", "frequent-flyer"]
Tone = Literal["playful-premium", "calm-premium", "energetic", "informative"]
# Output length target in words (email body and Instagram caption; push uses its
# 90-character limit instead). Single-select in the composer, default 150.
WordTarget = Literal[50, 100, 150, 250, 400]
WORD_TARGETS: tuple[WordTarget, ...] = (50, 100, 150, 250, 400)
DEFAULT_WORD_TARGET: WordTarget = 150
RunStatus = Literal[
    "queued",
    "running",
    "awaiting_approval",
    "escalated",
    "published",
    "rejected",
    "failed",
    "cancelled",
]
ACTIVE_STATUSES: frozenset[str] = frozenset({"queued", "running"})
TERMINAL_STATUSES: frozenset[str] = frozenset({"published", "rejected", "failed", "cancelled"})
ProviderMode = Literal["openai", "demo"]
RetrievalMode = Literal["hybrid", "bm25"]
StepName = Literal["plan", "research", "draft", "guard", "estimate", "approval", "publish"]
StepStatus = Literal["running", "succeeded", "failed", "skipped", "waiting"]
LayerStatus = Literal["pass", "fail", "warn", "skipped", "pending"]
VariantStatus = Literal["passed", "failed", "approved", "rejected", "published"]


class CamelModel(BaseModel):
    """Base: camelCase on the wire, snake_case in Python."""

    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)


# ---------- requests ----------


class CampaignControls(CamelModel):
    channels: list[Channel] = Field(min_length=1, max_length=3)
    audience: AudienceId
    tone: Tone
    word_target: WordTarget = DEFAULT_WORD_TARGET


GoalText = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True, min_length=BRIEF_MIN_CHARS, max_length=BRIEF_MAX_CHARS
    ),
]


class CreateRunInput(CamelModel):
    goal: GoalText
    controls: CampaignControls


class RejectInput(CamelModel):
    reason: Annotated[str, StringConstraints(strip_whitespace=True, min_length=5, max_length=500)]


class RefineInput(CamelModel):
    """A reviewer's follow-up instruction for the Copywriter (continues the same run)."""

    instruction: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=5, max_length=500)
    ]


# ---------- agent outputs ----------


class ChannelPlanItem(CamelModel):
    channel: Channel
    objective: str
    key_message: str


class Plan(CamelModel):
    tasks: list[str] = Field(min_length=1, max_length=8)
    audience_angle: str
    channel_plan: list[ChannelPlanItem] = Field(min_length=1, max_length=3)
    research_queries: list[str] = Field(min_length=1, max_length=6)


class Citation(CamelModel):
    chunk_id: str
    doc_id: str
    title: str
    category: str
    excerpt: str
    source_url: str
    keyword_score: float
    semantic_score: float | None
    fused_score: float


class KeyFact(CamelModel):
    statement: str
    citations: list[str]


class EvidencePack(CamelModel):
    queries: list[str]
    citations: list[Citation]
    key_facts: list[KeyFact]
    retrieval_mode: RetrievalMode
    fallback_reason: str | None = None


class Claim(CamelModel):
    text: str = Field(description="A factual statement made in the copy.")
    citations: list[str] = Field(description="Chunk IDs from the evidence pack supporting it.")


class EmailCopy(CamelModel):
    channel: Literal["email"] = "email"
    subject: str
    preheader: str
    headline: str
    body: str
    cta: str


class InstagramCopy(CamelModel):
    channel: Literal["instagram"] = "instagram"
    caption: str
    hashtags: list[str]
    alt_text: str
    cta: str


class PushCopy(CamelModel):
    channel: Literal["push"] = "push"
    title: str
    body: str
    cta: str


ChannelCopy = Annotated[EmailCopy | InstagramCopy | PushCopy, Field(discriminator="channel")]


class JudgeScore(CamelModel):
    brand_voice: float = Field(ge=1, le=5)
    audience_fit: float = Field(ge=1, le=5)
    clarity: float = Field(ge=1, le=5)
    reasons: list[str]

    def average(self) -> float:
        return round((self.brand_voice + self.audience_fit + self.clarity) / 3, 2)


class ChannelEstimate(CamelModel):
    channel: Channel
    reach: int
    media_cost_usd: float
    formula: str


class Estimate(CamelModel):
    label: str
    channels: list[ChannelEstimate]
    total_reach: int
    total_media_cost_usd: float
    cost_per_thousand_reached_usd: float | None
    assumptions: list[str]
    caveat: str


# ---------- persisted records ----------


class ToolCallRecord(CamelModel):
    tool: str
    permission: Literal["read", "write"]
    input: Any
    output_summary: str
    duration_ms: int


class ValidationLayerResult(CamelModel):
    layer: int = Field(ge=1, le=5)
    name: str
    status: LayerStatus
    details: list[str]


class RunStep(CamelModel):
    id: str
    run_id: str
    name: StepName
    agent: str
    attempt: int
    status: StepStatus
    started_at: str
    finished_at: str | None = None
    duration_ms: int | None = None
    input: Any = None
    output: Any = None
    error: str | None = None
    tool_calls: list[ToolCallRecord] = Field(default_factory=list)
    validation: list[ValidationLayerResult] = Field(default_factory=list)


class Violation(CamelModel):
    rule: str
    severity: Literal["hard", "soft"]
    message: str
    excerpt: str | None = None


class Variant(CamelModel):
    id: str
    run_id: str
    channel: Channel
    revision: int
    copy_: ChannelCopy = Field(alias="copy")
    claims: list[Claim]
    compliance_score: int
    status: VariantStatus
    violations: list[Violation]
    judge: JudgeScore | None
    validation: list[ValidationLayerResult]
    # Set when a human reviewer edited this version (actor, ISO timestamp).
    edited_by: str | None = None
    edited_at: str | None = None


EDIT_MAX_CHARS = 4000


class EditVariantInput(CamelModel):
    """A reviewer's edit: the full copy for the variant's channel."""

    copy_: ChannelCopy = Field(alias="copy")

    @model_validator(mode="after")
    def _size_cap(self) -> EditVariantInput:
        fields = self.copy_.model_dump(exclude={"channel"}).values()
        total = sum(len(" ".join(f)) if isinstance(f, list) else len(f) for f in fields)
        if total > EDIT_MAX_CHARS:
            raise ValueError(f"Edited copy is too long (max {EDIT_MAX_CHARS} characters)")
        return self


class Approval(CamelModel):
    id: str
    run_id: str
    decision: Literal["approved", "rejected"]
    actor: str
    reason: str | None
    created_at: str


class AuditEntry(CamelModel):
    id: str
    run_id: str
    actor: str
    action: str
    detail: str
    created_at: str


class CampaignRun(CamelModel):
    id: str
    goal: str
    controls: CampaignControls
    status: RunStatus
    provider_mode: ProviderMode
    revision_count: int = 0
    created_at: str
    updated_at: str
    error: str | None = None


# ---------- responses ----------


class RunDetail(CamelModel):
    run: CampaignRun
    steps: list[RunStep]
    plan: Plan | None
    evidence: EvidencePack | None
    variants: list[Variant]
    estimate: Estimate | None
    approval: Approval | None
    audit: list[AuditEntry]


class RunSummary(CamelModel):
    id: str
    goal: str
    status: RunStatus
    created_at: str
    provider_mode: ProviderMode


class RunList(CamelModel):
    runs: list[RunSummary]


class AppInfo(CamelModel):
    provider_mode: ProviderMode
    model: str | None
    retrieval: RetrievalMode
    persistence: Literal["memory", "postgres"]


class Health(CamelModel):
    status: Literal["ok"]
    provider_mode: ProviderMode


class ErrorBody(CamelModel):
    code: str
    message: str


class ApiErrorResponse(CamelModel):
    error: ErrorBody
