"""Reviewer edits: stored as a new version, re-validated by the deterministic
layers, recorded in the audit log, and approval stays blocked while an edit
introduces a hard violation."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.agents.approval import latest_variants
from app.domain.models import EmailCopy, PushCopy, RunDetail, Variant
from app.errors import ConflictError, NotFoundError
from app.main import create_app
from app.services.run_service import ChannelMismatchError, RunService
from tests.agent_harness import GOAL, brief, make_service


def latest(d: RunDetail, channel: str) -> Variant:
    return next(v for v in latest_variants(d) if v.channel == channel)


def awaiting() -> tuple[RunService, RunDetail]:
    svc = make_service()
    d = svc.create(brief())
    assert d.run.status == "awaiting_approval"
    return svc, d


def push_with(body: str) -> PushCopy:
    return PushCopy(title="Quiet the commute", body=body, cta="Open")


def test_clean_edit_is_a_new_version_marked_edited_and_rechecked() -> None:
    svc, d = awaiting()
    before = latest(d, "push")
    body = "Calmer rides with ANC: up to 5 hours with ANC on (Wireless Charging Case model)."
    after = svc.edit_variant(d.run.id, before.id, push_with(body))
    edited = latest(after, "push")
    assert edited.id != before.id and edited.revision == before.revision + 1
    assert edited.copy_.body == body  # type: ignore[union-attr]
    assert edited.edited_by is not None and edited.edited_at is not None
    assert edited.status == "passed" and edited.judge is None
    assert [layer.status for layer in edited.validation][:4] == ["pass", "pass", "pass", "skipped"]
    assert after.run.status == "awaiting_approval"
    entry = after.audit[-1]
    assert entry.action == "variant.edited" and "push copy edited" in entry.detail
    assert entry.actor.startswith("demo-reviewer")


def test_edit_introducing_a_wrong_fact_blocks_approval_until_fixed() -> None:
    svc, d = awaiting()
    push = latest(d, "push")
    bad = svc.edit_variant(d.run.id, push.id, push_with("Enjoy 30 hours battery on every ride!"))
    failed = latest(bad, "push")
    assert failed.status == "failed"
    assert {"battery_mismatch", "numeric_uncited"} & {v.rule for v in failed.violations}
    assert bad.run.status == "escalated"
    assert "hard violation" in bad.audit[-1].detail
    with pytest.raises(ConflictError, match="push"):
        svc.approve(d.run.id)
    fixed = svc.edit_variant(
        d.run.id, failed.id, push_with("Quieter rides with ANC. See AirPods 5.")
    )
    assert fixed.run.status == "awaiting_approval"
    done = svc.approve(d.run.id)
    assert done.run.status == "published"
    published = [v for v in done.variants if v.status == "published"]
    assert any(v.channel == "push" and v.edited_by for v in published)
    assert not any(v.status == "published" and v.id == failed.id for v in done.variants)


def test_banned_claim_and_channel_rule_are_rechecked_on_edit() -> None:
    svc, d = awaiting()
    push = latest(d, "push")
    out = svc.edit_variant(d.run.id, push.id, push_with("The best AirPods ever. " + "x" * 80))
    rules = {v.rule for v in latest(out, "push").violations}
    assert "push_length" in rules
    assert any(r.startswith("unsupported_superlative") or "superlative" in r for r in rules)


def test_edit_resets_approval_on_an_approvable_run() -> None:
    svc, d = awaiting()
    email = latest(d, "email")
    assert email.copy_.channel == "email"
    copy = email.copy_.model_copy(update={"subject": "A calmer commute, your way"})
    out = svc.edit_variant(d.run.id, email.id, copy)
    edited = latest(out, "email")
    assert edited.validation[4].status != "pass"  # human layer back to pending
    assert out.approval is None and edited.status == "passed"


def test_edit_guards_channel_version_and_run_state() -> None:
    svc, d = awaiting()
    push = latest(d, "push")
    with pytest.raises(ChannelMismatchError):
        svc.edit_variant(
            d.run.id,
            push.id,
            EmailCopy(subject="s", preheader="p", headline="h", body="b", cta="c"),
        )
    old = next(v for v in d.variants if v.channel == "instagram" and v.status == "failed")
    with pytest.raises(ConflictError, match="latest version"):
        svc.edit_variant(d.run.id, old.id, latest(d, "instagram").copy_)
    with pytest.raises(NotFoundError):
        svc.edit_variant(d.run.id, "nope", push.copy_)
    svc.approve(d.run.id)
    with pytest.raises(ConflictError, match="before a decision"):
        svc.edit_variant(d.run.id, push.id, push.copy_)


def test_edit_endpoint_contract_pii_and_size_guards() -> None:
    client = TestClient(create_app(run_in_background=False))
    body = {
        "goal": GOAL,
        "controls": {"channels": ["push"], "audience": "student", "tone": "energetic"},
    }
    run = client.post("/api/runs", json=body).json()
    variant = run["variants"][-1]
    url = f"/api/runs/{run['run']['id']}/variants/{variant['id']}"
    copy = {**variant["copy"], "body": "Quieter rides with ANC. See AirPods 5."}
    res = client.put(url, json={"copy": copy})
    assert res.status_code == 200, res.text
    edited = res.json()["variants"][-1]
    assert edited["editedBy"].startswith("demo-reviewer") and edited["editedAt"]
    pii = client.put(
        url.replace(variant["id"], edited["id"]),
        json={"copy": {**copy, "body": "Mail me at a@b.co"}},
    )
    assert pii.status_code == 422 and pii.json()["error"]["code"] == "pii_detected"
    huge = client.put(url, json={"copy": {**copy, "body": "x" * 5000}})
    assert huge.status_code == 422
