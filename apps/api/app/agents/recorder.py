"""Step recording for the trace UI and audit log: every node execution is
stored as a RunStep (agent, status, input/output JSON, duration, error,
tool calls, validation layers)."""

from __future__ import annotations

import time
import uuid
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import UTC, datetime
from typing import Any

from app.domain.models import (
    AuditEntry,
    RunDetail,
    RunStep,
    StepName,
    StepStatus,
    ToolCallRecord,
    ValidationLayerResult,
)
from app.repositories.base import RunRepository


class RunCancelledError(Exception):
    """Raised between steps when the reviewer pressed Stop."""


def now_iso() -> str:
    return datetime.now(UTC).isoformat()


def audit(repo: RunRepository, run_id: str, actor: str, action: str, detail: str) -> None:
    entry = AuditEntry(
        id=uuid.uuid4().hex,
        run_id=run_id,
        actor=actor,
        action=action,
        detail=detail,
        created_at=now_iso(),
    )
    repo.update(run_id, lambda d: d.audit.append(entry))


def safe_error(exc: BaseException) -> str:
    return f"{type(exc).__name__}: {str(exc)[:240]}"


class StepHandle:
    def __init__(self, step: RunStep) -> None:
        self.step = step
        self.status: StepStatus = "succeeded"

    def tool(self, record: ToolCallRecord) -> None:
        self.step.tool_calls.append(record)

    def layer(self, layer: ValidationLayerResult) -> None:
        self.step.validation.append(layer)

    def set_output(self, output: Any) -> None:
        self.step.output = output


def _replace_step(step: RunStep) -> Any:
    def mutate(d: RunDetail) -> None:
        d.steps = [step if s.id == step.id else s for s in d.steps]

    return mutate


def ensure_not_cancelled(repo: RunRepository, run_id: str) -> None:
    detail = repo.get(run_id)
    if detail is None or detail.run.status == "cancelled":
        raise RunCancelledError(run_id)


@contextmanager
def recorded_step(
    repo: RunRepository, run_id: str, name: StepName, agent: str, attempt: int, input_: Any
) -> Iterator[StepHandle]:
    ensure_not_cancelled(repo, run_id)
    step = RunStep(
        id=uuid.uuid4().hex,
        run_id=run_id,
        name=name,
        agent=agent,
        attempt=attempt,
        status="running",
        started_at=now_iso(),
        input=input_,
    )
    repo.update(run_id, lambda d: d.steps.append(step))
    handle = StepHandle(step)
    started = time.perf_counter()
    try:
        yield handle
    except Exception as exc:
        handle.status = "failed"
        step.error = safe_error(exc)
        raise
    finally:
        current = repo.get(run_id)
        cancelled = current is not None and current.run.status == "cancelled"
        if cancelled and handle.status == "succeeded":
            handle.status, step.error = "skipped", "Stopped by user"
        step.status = handle.status
        step.finished_at = now_iso()
        step.duration_ms = round((time.perf_counter() - started) * 1000)
        repo.update(run_id, _replace_step(step))
