from __future__ import annotations

import pytest

from app.errors import PermissionDeniedError
from tests.agent_harness import brief, make_service


def _awaiting():
    svc = make_service()
    run_id = svc.create(brief()).run.id
    return svc, run_id


def test_publish_without_approval_token_raises() -> None:
    svc, run_id = _awaiting()
    registry = svc._deps.registry
    with pytest.raises(PermissionDeniedError):
        registry.call("publish_campaign", {"run_id": run_id, "variant_ids": ["x"]})
    assert svc.get(run_id).run.status == "awaiting_approval"


def test_publish_with_forged_token_raises() -> None:
    svc, run_id = _awaiting()
    with pytest.raises(PermissionDeniedError):
        svc._deps.registry.call(
            "publish_campaign", {"run_id": run_id, "variant_ids": ["x"]}, approval_token="forged"
        )


def test_token_is_single_use_and_bound_to_its_run() -> None:
    svc, run_id = _awaiting()
    repo = svc._deps.repo
    repo.store_approval_token(run_id, "t1")
    assert repo.consume_approval_token("other-run", "t1") is False
    assert repo.consume_approval_token(run_id, "t1") is True
    assert repo.consume_approval_token(run_id, "t1") is False


def test_unknown_tool_is_denied() -> None:
    svc, _ = _awaiting()
    with pytest.raises(PermissionDeniedError):
        svc._deps.registry.call("delete_everything", {})
