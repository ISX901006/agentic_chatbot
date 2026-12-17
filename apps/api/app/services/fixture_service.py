"""Phase-1 stand-in for the agent workflow: returns a fixed RunDetail in the
final API shape so the web app can be built against real HTTP. Replaced by
the LangGraph-backed RunService in phase 3 (same router, same shapes)."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime

from app.domain.models import (
    Approval,
    AuditEntry,
    CampaignRun,
    Claim,
    CreateRunInput,
    PushCopy,
    RunDetail,
    RunStep,
    RunSummary,
    Variant,
)
from app.errors import ConflictError, NotFoundError


def _now() -> str:
    return datetime.now(UTC).isoformat()


def _fixture_variant(run_id: str) -> Variant:
    copy = PushCopy(title="CNY on the MRT", body="Up to 5 hours of ANC listening.", cta="Explore")
    claim = Claim(text="Up to 5 hours of ANC listening", citations=["airpods5-specs#battery"])
    return Variant(
        id=f"{run_id}-push-1",
        run_id=run_id,
        channel="push",
        revision=1,
        copy=copy,
        claims=[claim],
        compliance_score=100,
        status="passed",
        violations=[],
        judge=None,
        validation=[],
    )


class FixtureRunService:
    def __init__(self) -> None:
        self._runs: dict[str, RunDetail] = {}

    def create(self, data: CreateRunInput, mode: str) -> RunDetail:
        run_id = uuid.uuid4().hex[:12]
        now = _now()
        run = CampaignRun(
            id=run_id,
            goal=data.goal,
            controls=data.controls,
            status="awaiting_approval",
            provider_mode="demo" if mode == "demo" else "openai",
            created_at=now,
            updated_at=now,
        )
        step = RunStep(
            id=f"{run_id}-plan",
            run_id=run_id,
            name="plan",
            agent="fixture",
            attempt=1,
            status="succeeded",
            started_at=now,
            finished_at=now,
            duration_ms=0,
        )
        audit = AuditEntry(
            id=uuid.uuid4().hex,
            run_id=run_id,
            actor="system",
            action="run.created",
            detail="Fixture run",
            created_at=now,
        )
        detail = RunDetail(
            run=run,
            steps=[step],
            plan=None,
            evidence=None,
            variants=[_fixture_variant(run_id)],
            estimate=None,
            approval=None,
            audit=[audit],
        )
        self._runs[run_id] = detail
        return detail

    def get(self, run_id: str) -> RunDetail:
        if run_id not in self._runs:
            raise NotFoundError(f"Run {run_id} not found")
        return self._runs[run_id]

    def list(self) -> list[RunSummary]:
        return [
            RunSummary(
                id=d.run.id,
                goal=d.run.goal,
                status=d.run.status,
                created_at=d.run.created_at,
                provider_mode=d.run.provider_mode,
            )
            for d in reversed(self._runs.values())
        ]

    def decide(self, run_id: str, decision: str, reason: str | None) -> RunDetail:
        detail = self.get(run_id)
        if detail.run.status != "awaiting_approval":
            raise ConflictError("Run is not awaiting approval")
        approved = decision == "approved"
        detail.run.status = "published" if approved else "rejected"
        detail.approval = Approval(
            id=uuid.uuid4().hex,
            run_id=run_id,
            decision="approved" if approved else "rejected",
            actor="reviewer",
            reason=reason,
            created_at=_now(),
        )
        return detail

    def cancel(self, run_id: str) -> RunDetail:
        detail = self.get(run_id)
        detail.run.status = "cancelled"
        return detail
