"""Copywriter agent (LLM, structured output): plan + evidence -> one draft
per requested channel; every factual claim carries citation chunk IDs.
On revisions it receives the Guardian's violations as feedback and only
redrafts the failing channels."""

from __future__ import annotations

import json
import uuid
from collections.abc import Callable
from dataclasses import dataclass

from app.agents.deps import AgentDeps
from app.agents.recorder import audit, recorded_step
from app.agents.researcher import format_evidence
from app.agents.schemas import CopyDraft, EmailDraft, InstagramDraft, PushDraft
from app.agents.structured import call_structured
from app.domain.compliance.length_rules import length_brief
from app.domain.models import (
    CampaignControls,
    Channel,
    ChannelCopy,
    Claim,
    EmailCopy,
    EvidencePack,
    InstagramCopy,
    Plan,
    PushCopy,
    Variant,
)
from app.prompts import copywriter as prompt


@dataclass(frozen=True)
class Refinement:
    """A reviewer's follow-up instruction plus the current latest version per channel
    (reviewer edits included), which the Copywriter revises."""

    instruction: str
    current: dict[Channel, Variant]

    def current_copy_json(self) -> str:
        return json.dumps({c: v.copy_.model_dump(by_alias=True) for c, v in self.current.items()})


def to_copy(channel: Channel, draft: CopyDraft) -> tuple[ChannelCopy, list[Claim]]:
    part = getattr(draft, channel)
    if isinstance(part, EmailDraft):
        email = EmailCopy(
            subject=part.subject,
            preheader=part.preheader,
            headline=part.headline,
            body=part.body,
            cta=part.cta,
        )
        return email, part.claims
    if isinstance(part, InstagramDraft):
        ig = InstagramCopy(
            caption=part.caption, hashtags=part.hashtags, alt_text=part.alt_text, cta=part.cta
        )
        return ig, part.claims
    if isinstance(part, PushDraft):
        return PushCopy(title=part.title, body=part.body, cta=part.cta), part.claims
    raise ValueError(f"Draft is missing channel {channel}")


def _validator(channels: list[Channel]) -> Callable[[CopyDraft], None]:
    def validate(draft: CopyDraft) -> None:
        missing = draft.missing(channels)
        if missing:
            raise ValueError(f"Missing drafts for requested channels: {missing}")

    return validate


def _variables(
    goal: str,
    controls: CampaignControls,
    plan: Plan,
    evidence: EvidencePack,
    channels: list[Channel],
    feedback: dict[str, list[str]],
    refinement: Refinement | None = None,
) -> dict[str, str]:
    channel_plan = [p.model_dump(by_alias=True) for p in plan.channel_plan if p.channel in channels]
    return {
        "goal": goal,
        "channels": ", ".join(channels),
        "angle": plan.audience_angle,
        "tone": controls.tone,
        "channel_plan": json.dumps(channel_plan),
        "evidence": format_evidence(evidence),
        "key_facts": json.dumps([k.model_dump() for k in evidence.key_facts]),
        "length_rules": length_brief(channels, controls.word_target),
        "feedback": json.dumps(feedback) if feedback else "none",
        "current_copy": refinement.current_copy_json() if refinement else "none",
        "instruction": refinement.instruction if refinement else "none",
    }


def run_copywriter(
    deps: AgentDeps,
    run_id: str,
    goal: str,
    controls: CampaignControls,
    plan: Plan,
    evidence: EvidencePack,
    channels: list[Channel],
    attempt: int,
    feedback: dict[str, list[str]],
    refinement: Refinement | None = None,
) -> list[Variant]:
    step_input = {
        "channels": channels,
        "attempt": attempt,
        "wordTarget": controls.word_target,
        "feedback": feedback,
        "instruction": refinement.instruction if refinement else None,
        "promptVersion": prompt.VERSION,
    }
    with recorded_step(deps.repo, run_id, "draft", "Copywriter", attempt, step_input) as handle:
        context = {
            "goal": goal,
            "controls": controls,
            "evidence": evidence,
            "channels": channels,
            "all_channels": controls.channels,
            "attempt": attempt,
            "instruction": refinement.instruction if refinement else None,
            "current": refinement.current if refinement else {},
        }
        draft = call_structured(
            deps.provider,
            handle,
            CopyDraft,
            prompt.PROMPT,
            _variables(goal, controls, plan, evidence, channels, feedback, refinement),
            context,
            validate=_validator(channels),
        )
        variants = []
        for channel in channels:
            copy, claims = to_copy(channel, draft)
            variants.append(
                Variant(
                    id=uuid.uuid4().hex[:12],
                    run_id=run_id,
                    channel=channel,
                    revision=attempt,
                    copy=copy,
                    claims=claims,
                    compliance_score=0,
                    status="failed",
                    violations=[],
                    judge=None,
                    validation=[],
                )
            )
        handle.set_output({"variants": [v.model_dump(by_alias=True) for v in variants]})
    if refinement is not None:
        audit(
            deps.repo,
            run_id,
            "Copywriter",
            "copy.revised",
            f"Attempt {attempt}: revised {', '.join(channels)} from the reviewer instruction",
        )
    return variants
