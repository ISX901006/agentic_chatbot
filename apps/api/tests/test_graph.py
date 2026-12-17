"""LangGraph workflow: revision-loop termination, approval interrupt, publish gate."""

from __future__ import annotations

from typing import Any

import pytest

from app.agents.schemas import CopyDraft, PushDraft
from app.domain.models import Claim
from app.errors import ConflictError
from tests.agent_harness import brief, make_service


def always_bad_push(_: dict[str, Any]) -> CopyDraft:
    bad = PushDraft(
        title="Hi",
        body="Enjoy 30 hours battery on every ride!",
        cta="Open",
        claims=[Claim(text="30 hours battery", citations=["airpods5-specs#battery"])],
    )
    return CopyDraft(push=bad)


def test_happy_path_revises_seeded_superlative_once_then_waits_for_human() -> None:
    svc = make_service()
    d = svc.create(brief())
    assert d.run.status == "awaiting_approval"
    assert d.run.revision_count == 1
    assert [s.name for s in d.steps] == [
        "plan",
        "research",
        "draft",
        "guard",
        "draft",
        "guard",
        "estimate",
        "approval",
    ]
    assert d.steps[-1].status == "waiting"
    first_ig = next(v for v in d.variants if v.channel == "instagram")
    assert first_ig.status == "failed" and first_ig.judge is None


def test_revision_loop_terminates_after_two_revisions_and_escalates() -> None:
    svc = make_service(overrides={CopyDraft: always_bad_push})
    d = svc.create(brief(["push"]))
    assert d.run.status == "escalated"
    assert d.run.revision_count == 2
    assert [s.attempt for s in d.steps if s.name == "draft"] == [1, 2, 3]
    assert all(v.status == "failed" for v in d.variants)
    assert any(v.rule == "fact_battery" for v in d.variants[-1].violations)


def test_escalated_run_cannot_be_approved_but_can_be_rejected() -> None:
    svc = make_service(overrides={CopyDraft: always_bad_push})
    run_id = svc.create(brief(["push"])).run.id
    with pytest.raises(ConflictError):
        svc.approve(run_id)
    d = svc.reject(run_id, "Battery claim is wrong")
    assert d.run.status == "rejected"


def test_nothing_is_published_before_the_human_decides() -> None:
    svc = make_service()
    d = svc.create(brief())
    assert all(v.status != "published" for v in d.variants)
    assert not any(s.name == "publish" for s in d.steps)


def test_approval_resumes_interrupt_and_publishes_with_audit() -> None:
    svc = make_service()
    run_id = svc.create(brief()).run.id
    d = svc.approve(run_id)
    assert d.run.status == "published"
    publish = next(s for s in d.steps if s.name == "publish")
    assert publish.tool_calls[0].tool == "publish_campaign"
    assert publish.tool_calls[0].permission == "write"
    actions = [a.action for a in d.audit]
    assert "approval.approved" in actions and "campaign.published" in actions
    assert d.approval is not None and d.approval.actor.startswith("demo-reviewer")


def test_reject_requires_no_publish_and_records_reason() -> None:
    svc = make_service()
    run_id = svc.create(brief()).run.id
    d = svc.reject(run_id, "Tone is off for this audience")
    assert d.run.status == "rejected"
    assert d.approval is not None and d.approval.reason == "Tone is off for this audience"
    assert not any(s.name == "publish" for s in d.steps)
    assert svc.repo.get(run_id).variants[-1].validation[-1].status == "fail"


def test_double_approval_is_rejected() -> None:
    svc = make_service()
    run_id = svc.create(brief()).run.id
    svc.approve(run_id)
    with pytest.raises(ConflictError):
        svc.approve(run_id)


def test_cancel_marks_run_cancelled_and_blocks_approval() -> None:
    svc = make_service()
    run_id = svc.create(brief()).run.id
    d = svc.cancel(run_id)
    assert d.run.status == "cancelled"
    assert d.steps[-1].status == "skipped"
    with pytest.raises(ConflictError):
        svc.approve(run_id)


def test_stop_during_a_step_skips_it_and_halts_the_graph() -> None:
    holder: dict[str, Any] = {}

    def cancel_mid_draft(ctx: dict[str, Any]) -> CopyDraft:
        holder["svc"].cancel(holder["run_id"])
        from app.providers.mock_builders import build_copy

        return build_copy(ctx)

    svc = make_service(overrides={CopyDraft: cancel_mid_draft})
    holder["svc"] = svc
    original_create = svc.repo.create

    def capture(detail: Any) -> None:
        holder["run_id"] = detail.run.id
        original_create(detail)

    svc.repo.create = capture  # type: ignore[method-assign]
    d = svc.create(brief(["push"]))
    assert d.run.status == "cancelled"
    draft = next(s for s in d.steps if s.name == "draft")
    assert draft.status == "skipped" and draft.error == "Stopped by user"
    assert not any(s.name == "guard" for s in d.steps)
