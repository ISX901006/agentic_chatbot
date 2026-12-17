from __future__ import annotations

from fastapi.testclient import TestClient

from app.domain.guardrails import find_pii
from app.main import create_app
from app.rate_limit import RateLimiter
from tests.test_api_contract import BRIEF


def test_pii_is_detected_in_briefs() -> None:
    assert find_pii("Email jane@example.com") == ["email address"]
    assert find_pii("Call +65 9123 4567") == ["phone number"]
    assert find_pii("NRIC S1234567D") == ["NRIC/FIN"]
    assert find_pii("Promote AirPods 5 for CNY on the MRT, US$129") == []


def test_brief_with_pii_is_refused_before_any_agent_runs() -> None:
    client = TestClient(create_app(run_in_background=False))
    res = client.post("/api/runs", json={**BRIEF, "goal": BRIEF["goal"] + " Contact a@b.co"})
    assert res.status_code == 422
    assert res.json()["error"]["code"] == "pii_detected"
    assert client.get("/api/runs").json()["runs"] == []


def test_brief_length_cap_enforced() -> None:
    client = TestClient(create_app(run_in_background=False))
    res = client.post("/api/runs", json={**BRIEF, "goal": "x" * 1201})
    assert res.status_code == 422


def test_rate_limiter_sliding_window() -> None:
    limiter = RateLimiter(limit=2, window_s=60)
    assert limiter.allow("ip", now=0) and limiter.allow("ip", now=1)
    assert not limiter.allow("ip", now=2)
    assert limiter.allow("other", now=2)
    assert limiter.allow("ip", now=61)


def test_run_creation_is_rate_limited(monkeypatch) -> None:
    monkeypatch.setenv("RATE_LIMIT_PER_MINUTE", "1")
    from app.settings import get_settings

    get_settings.cache_clear()
    client = TestClient(create_app(run_in_background=False))
    assert client.post("/api/runs", json=BRIEF).status_code == 201
    res = client.post("/api/runs", json=BRIEF)
    assert res.status_code == 429
    assert res.json()["error"]["code"] == "rate_limited"
