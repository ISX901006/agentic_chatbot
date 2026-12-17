"""Deterministic part of the Brand Guardian: layers 2 and 3 for one variant,
plus the compliance score. Pure functions, no I/O, no LLM."""

from __future__ import annotations

from pydantic import BaseModel

from app.domain.compliance.banned import check_banned
from app.domain.compliance.channel_rules import check_channel_rules
from app.domain.compliance.facts_check import check_facts
from app.domain.compliance.grounding import check_grounding
from app.domain.compliance.length_rules import check_length
from app.domain.compliance.text import copy_text
from app.domain.facts import FactTable
from app.domain.models import (
    ChannelCopy,
    Claim,
    EvidencePack,
    JudgeScore,
    ValidationLayerResult,
    Violation,
)

HARD_PENALTY = 30
SOFT_PENALTY = 5
JUDGE_THRESHOLD = 3.5


class DeterministicReport(BaseModel):
    violations: list[Violation]
    layers: list[ValidationLayerResult]

    @property
    def hard_failed(self) -> bool:
        return any(v.severity == "hard" for v in self.violations)


def compliance_score(violations: list[Violation]) -> int:
    hard = sum(1 for v in violations if v.severity == "hard")
    soft = len(violations) - hard
    return max(0, 100 - HARD_PENALTY * hard - SOFT_PENALTY * soft)


def layer(number: int, name: str, violations: list[Violation]) -> ValidationLayerResult:
    if any(v.severity == "hard" for v in violations):
        status = "fail"
    elif violations:
        status = "warn"
    else:
        status = "pass"
    details = [f"{v.rule}: {v.message}" for v in violations] or ["All checks passed"]
    return ValidationLayerResult(layer=number, name=name, status=status, details=details)


def check_variant(
    copy: ChannelCopy,
    claims: list[Claim],
    evidence: EvidencePack,
    facts: FactTable,
    word_target: int | None = None,
) -> DeterministicReport:
    """Layers 2-3. `word_target` None skips the length rule (used by unit tests
    that exercise other rules in isolation)."""
    text = copy_text(copy)
    grounding = check_grounding(text, claims, evidence)
    policy = check_facts(text, facts) + check_banned(text) + check_channel_rules(copy)
    if word_target is not None:
        policy += check_length(copy, word_target)
    layers = [
        ValidationLayerResult(
            layer=1,
            name="Schema",
            status="pass",
            details=["Structured output parsed and validated"],
        ),
        layer(2, "Grounding", grounding),
        layer(3, "Facts, banned claims, channel and length rules", policy),
    ]
    return DeterministicReport(violations=grounding + policy, layers=layers)


def judge_layer(
    judge: JudgeScore | None, hard_failed: bool
) -> tuple[ValidationLayerResult, list[Violation]]:
    """Layer 4. The judge never overrides a hard failure: it is skipped then."""
    if hard_failed or judge is None:
        reason = "Skipped: hard failure in layers 1-3" if hard_failed else "Judge unavailable"
        return ValidationLayerResult(
            layer=4, name="LLM judge", status="skipped", details=[reason]
        ), []
    avg = judge.average()
    detail = f"Average {avg} (threshold {JUDGE_THRESHOLD})"
    if avg >= JUDGE_THRESHOLD:
        return ValidationLayerResult(layer=4, name="LLM judge", status="pass", details=[detail]), []
    v = Violation(rule="judge_below_threshold", severity="soft", message=detail)
    return ValidationLayerResult(layer=4, name="LLM judge", status="warn", details=[detail]), [v]


def human_layer(status: str, detail: str) -> ValidationLayerResult:
    mapped = {"pending": "skipped", "approved": "pass", "rejected": "fail"}[status]
    return ValidationLayerResult(layer=5, name="Human approval", status=mapped, details=[detail])
