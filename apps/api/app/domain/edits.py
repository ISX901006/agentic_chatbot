"""Reviewer edits: business rules for re-validating human-edited copy and for
the approval gate. Pure functions, no I/O.

An edited variant is a NEW version of that channel's variant. Its deterministic
layers (2 grounding, 3 facts / banned claims / channel and length rules) are
re-run on the edited text, the LLM judge (layer 4) is not re-run, and the human
layer (5) goes back to pending: an edit always resets approval.
"""

from __future__ import annotations

from app.domain.compliance.guardian_rules import (
    DeterministicReport,
    compliance_score,
    human_layer,
)
from app.domain.models import ChannelCopy, RunStatus, ValidationLayerResult, Variant


def edited_variant(
    previous: Variant,
    copy: ChannelCopy,
    report: DeterministicReport,
    *,
    new_id: str,
    revision: int,
    actor: str,
    at: str,
) -> Variant:
    layers = [
        ValidationLayerResult(
            layer=1, name="Schema", status="pass", details=["Reviewer edit parsed and validated"]
        ),
        *report.layers[1:3],
        ValidationLayerResult(
            layer=4,
            name="LLM judge",
            status="skipped",
            details=["Not re-run for reviewer edits; deterministic layers 2-3 re-checked"],
        ),
        human_layer("pending", "Edited by reviewer; awaiting decision"),
    ]
    return previous.model_copy(
        update={
            "id": new_id,
            "revision": revision,
            "copy_": copy,
            "violations": report.violations,
            "validation": layers,
            "judge": None,
            "compliance_score": compliance_score(report.violations),
            "status": "failed" if report.hard_failed else "passed",
            "edited_by": actor,
            "edited_at": at,
        }
    )


def blocking_channels(latest: list[Variant]) -> list[str]:
    """Channels whose newest version fails a hard check: approval is blocked."""
    return [v.channel for v in latest if v.status == "failed"]


def gate_status(latest: list[Variant]) -> RunStatus:
    """Run status at the human gate: approvable only if every latest variant passes."""
    return "escalated" if blocking_channels(latest) else "awaiting_approval"


def edit_summary(variant: Variant) -> str:
    hard = [v.rule for v in variant.violations if v.severity == "hard"]
    check = f"{len(hard)} hard violation(s): {', '.join(hard)}" if hard else "passed"
    return (
        f"{variant.channel} copy edited by reviewer (version {variant.revision}); "
        f"deterministic re-check {check}; approval reset"
    )
