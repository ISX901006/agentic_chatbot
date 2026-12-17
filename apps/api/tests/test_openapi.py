"""OpenAPI is the contract source of truth; the web app mirrors these schemas."""

from __future__ import annotations

from fastapi.testclient import TestClient

from app.main import create_app


def test_openapi_exposes_run_contract_with_camel_case_fields() -> None:
    spec = TestClient(create_app(run_in_background=False)).get("/openapi.json").json()
    schemas = spec["components"]["schemas"]
    assert {"RunDetail", "Variant", "EvidencePack", "Citation", "Estimate"} <= set(schemas)
    assert {"keywordScore", "semanticScore", "fusedScore", "chunkId"} <= set(
        schemas["Citation"]["properties"]
    )
    assert "copy" in schemas["Variant"]["properties"]
    paths = set(spec["paths"])
    assert {
        "/api/runs",
        "/api/runs/{run_id}",
        "/api/runs/{run_id}/approve",
        "/api/runs/{run_id}/reject",
        "/api/runs/{run_id}/cancel",
        "/health",
    } <= paths
