"""SqlRunRepository against SQLite (same SQLAlchemy code path as Postgres)."""

from __future__ import annotations

from pathlib import Path

from sqlalchemy import select

from app.domain.models import AuditEntry, CampaignControls, CampaignRun, RunDetail
from app.repositories.sql import SqlRunRepository, audit_table


def _detail(run_id: str) -> RunDetail:
    controls = CampaignControls(channels=["push"], audience="student", tone="energetic")
    run = CampaignRun(
        id=run_id,
        goal="g" * 25,
        controls=controls,
        status="running",
        provider_mode="demo",
        created_at="2026-12-17T00:00:00",
        updated_at="x",
    )
    return RunDetail(
        run=run,
        steps=[],
        plan=None,
        evidence=None,
        variants=[],
        estimate=None,
        approval=None,
        audit=[],
    )


def test_roundtrip_update_audit_and_tokens(tmp_path: Path) -> None:
    repo = SqlRunRepository(f"sqlite:///{tmp_path / 'db.sqlite'}")
    repo.create(_detail("r1"))
    entry = AuditEntry(id="a1", run_id="r1", actor="t", action="x", detail="d", created_at="now")

    def mutate(d: RunDetail) -> None:
        d.run.status = "awaiting_approval"
        d.audit.append(entry)

    repo.update("r1", mutate)
    got = repo.get("r1")
    assert got is not None and got.run.status == "awaiting_approval"
    assert [s.status for s in repo.list()] == ["awaiting_approval"]
    with repo._engine.connect() as conn:
        assert [r.action for r in conn.execute(select(audit_table))] == ["x"]
    repo.store_approval_token("r1", "tok")
    assert repo.consume_approval_token("r1", "tok") is True
    assert repo.consume_approval_token("r1", "tok") is False
