"""Refinement: a follow-up instruction continues the SAME run. The Copywriter
revises with the brief, current copy (reviewer edits included), Guardian
findings and the instruction; all layers re-run; publishing still needs a new
explicit approval; the audit log records the request and the revision."""

from __future__ import annotations

from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.agents.approval import latest_variants
from app.agents.schemas import CopyDraft, PushDraft
from app.domain.models import Claim, PushCopy, RunDetail
from app.errors import ConflictError
from app.main import create_app
from app.providers.mock_builders import build_copy
from tests.agent_harness import GOAL, brief, make_service

INSTRUCTION = "Make the push notification warmer and mention the commute."


def test_refine_redrafts_revalidates_and_returns_to_the_gate() -> None:
    svc = make_service()
    d = svc.create(brief())
    before = {v.channel: v.revision for v in latest_variants(d)}
    out = svc.refine(d.run.id, INSTRUCTION)
    assert out.run.id == d.run.id and out.run.status == "awaiting_approval"
    latest = latest_variants(out)
    assert all(v.revision > before[v.channel] for v in latest)
    assert all(v.validation[4].status == "pending" for v in latest)
    drafts = [s for s in out.steps if s.name == "draft"]
    assert drafts[-1].input["instruction"] == INSTRUCTION
    assert [s.name for s in out.steps][-3:] == ["guard", "estimate", "approval"]
    approvals = [s for s in out.steps if s.name == "approval"]
    assert [s.status for s in approvals] == ["succeeded", "waiting"]
    assert approvals[0].output == {"decision": "refine"}
    actions = [a.action for a in out.audit]
    assert "run.refine_requested" in actions and "copy.revised" in actions
    assert actions[-1] == "run.awaiting_approval"
    assert next(a for a in out.audit if a.action == "run.refine_requested").detail.endswith(
        INSTRUCTION
    )


def test_refine_never_publishes_without_a_new_approval() -> None:
    svc = make_service()
    d = svc.create(brief())
    out = svc.refine(d.run.id, INSTRUCTION)
    assert out.run.status == "awaiting_approval" and out.approval is None
    assert not any(s.name == "publish" for s in out.steps)
    done = svc.approve(d.run.id)
    assert done.run.status == "published"


def test_copywriter_receives_instruction_current_copy_and_findings() -> None:
    seen: list[dict[str, Any]] = []

    def spy(ctx: dict[str, Any]) -> CopyDraft:
        seen.append(ctx)
        return build_copy(ctx)

    svc = make_service(overrides={CopyDraft: spy})
    d = svc.create(brief(["push"]))
    push = latest_variants(d)[0]
    edited = PushCopy(
        title="Quiet the commute", body="Your ride, calmer. See AirPods 5.", cta="Open"
    )
    svc.edit_variant(d.run.id, push.id, edited)
    out = svc.refine(d.run.id, INSTRUCTION)
    ctx = seen[-1]
    assert ctx["instruction"] == INSTRUCTION
    assert ctx["current"]["push"].copy_.body == edited.body  # reviewer edit is the base
    assert ctx["goal"] == GOAL
    # Demo Mode keeps a passing current version, so the reviewer's edit survives.
    final = latest_variants(out)[0]
    assert final.copy_.body == edited.body and final.edited_by is None


def bad_push() -> PushDraft:
    return PushDraft(
        title="Hi",
        body="Enjoy 30 hours battery on every ride!",
        cta="Open",
        claims=[Claim(text="30 hours battery", citations=["airpods5-specs#battery"])],
    )


def test_escalated_run_can_be_refined_with_a_fresh_revision_budget() -> None:
    def copy(ctx: dict[str, Any]) -> CopyDraft:
        fixed = ctx.get("instruction") is not None
        return build_copy(ctx) if fixed else CopyDraft(push=bad_push())

    svc = make_service(overrides={CopyDraft: copy})
    d = svc.create(brief(["push"]))
    assert d.run.status == "escalated"
    out = svc.refine(d.run.id, "Use only the cited battery figure for the right model.")
    assert out.run.status == "awaiting_approval"
    assert latest_variants(out)[0].status == "passed"
    feedback = [s for s in out.steps if s.name == "draft"][-1].input["feedback"]
    assert any("battery" in f or "numeric" in f for f in feedback["push"])


def test_refine_that_still_fails_escalates_again_after_its_own_revisions() -> None:
    svc = make_service(overrides={CopyDraft: lambda _ctx: CopyDraft(push=bad_push())})
    d = svc.create(brief(["push"]))
    out = svc.refine(d.run.id, "Try again with a different angle please.")
    assert out.run.status == "escalated"
    drafts = [s.attempt for s in out.steps if s.name == "draft"]
    assert drafts == [1, 2, 3, 4, 5, 6]  # 3 drafts per round: first + 2 revisions
    with pytest.raises(ConflictError):
        svc.approve(d.run.id)


def test_refine_only_at_the_gate() -> None:
    svc = make_service()
    d = svc.create(brief())
    svc.approve(d.run.id)
    with pytest.raises(ConflictError, match="approval gate"):
        svc.refine(d.run.id, INSTRUCTION)


def test_refine_endpoint_validates_instruction() -> None:
    client = TestClient(create_app(run_in_background=False))
    body = {
        "goal": GOAL,
        "controls": {"channels": ["push"], "audience": "student", "tone": "energetic"},
    }
    run_id = client.post("/api/runs", json=body).json()["run"]["id"]
    url = f"/api/runs/{run_id}/refine"
    assert client.post(url, json={"instruction": "hi"}).status_code == 422
    pii = client.post(url, json={"instruction": "Email the draft to a@b.co please"})
    assert pii.status_code == 422 and pii.json()["error"]["code"] == "pii_detected"
    ok = client.post(url, json={"instruction": INSTRUCTION})
    assert ok.status_code == 200, ok.text
    detail = RunDetail.model_validate(ok.json())
    assert detail.run.status == "awaiting_approval"
