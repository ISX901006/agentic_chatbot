"""HTTP contract tests: shapes the web app's Zod schemas rely on."""

from __future__ import annotations

from fastapi.testclient import TestClient

from app.main import create_app

BRIEF = {
    "goal": "Promote AirPods 5 to MRT commuters in Singapore for Chinese New Year.",
    "controls": {"channels": ["push"], "audience": "mrt-commuter", "tone": "playful-premium"},
}


def _client() -> TestClient:
    return TestClient(create_app(run_in_background=False))


def test_health_reports_demo_mode_without_key() -> None:
    res = _client().get("/health")
    assert res.status_code == 200
    assert res.json() == {"status": "ok", "providerMode": "demo"}
    assert res.headers["x-content-type-options"] == "nosniff"


def test_info_exposes_no_secrets() -> None:
    body = _client().get("/api/info").json()
    assert body == {
        "providerMode": "demo",
        "model": None,
        "retrieval": "bm25",
        "persistence": "memory",
    }


def test_create_run_returns_camel_case_run_detail() -> None:
    res = _client().post("/api/runs", json=BRIEF)
    assert res.status_code == 201
    body = res.json()
    assert set(body) == {
        "run",
        "steps",
        "plan",
        "evidence",
        "variants",
        "estimate",
        "approval",
        "audit",
    }
    assert {"providerMode", "revisionCount", "createdAt"} <= set(body["run"])
    assert body["run"]["status"] == "awaiting_approval"
    assert body["variants"][-1]["copy"]["channel"] == "push"
    assert "token" not in res.text.lower()


def test_validation_errors_use_consistent_error_shape() -> None:
    res = _client().post("/api/runs", json={**BRIEF, "goal": "too short"})
    assert res.status_code == 422
    assert res.json()["error"]["code"] == "validation_error"


def test_unknown_run_is_404_with_error_shape() -> None:
    res = _client().get("/api/runs/nope")
    assert res.status_code == 404
    assert res.json() == {"error": {"code": "not_found", "message": "Run nope not found"}}


def test_cors_allows_only_configured_origin() -> None:
    client = _client()
    ok = client.options(
        "/api/runs",
        headers={"Origin": "http://localhost:3000", "Access-Control-Request-Method": "POST"},
    )
    bad = client.options(
        "/api/runs",
        headers={"Origin": "https://evil.example", "Access-Control-Request-Method": "POST"},
    )
    assert ok.headers.get("access-control-allow-origin") == "http://localhost:3000"
    assert "access-control-allow-origin" not in bad.headers


def test_cors_preflight_allows_put_for_reviewer_edits_but_not_delete() -> None:
    client = TestClient(create_app(run_in_background=False))
    origin = {"Origin": "http://localhost:3000"}
    put = client.options(
        "/api/runs/x/variants/y", headers={**origin, "Access-Control-Request-Method": "PUT"}
    )
    assert put.status_code == 200
    assert "PUT" in put.headers["access-control-allow-methods"]
    delete = client.options(
        "/api/runs/x", headers={**origin, "Access-Control-Request-Method": "DELETE"}
    )
    assert delete.status_code == 400
