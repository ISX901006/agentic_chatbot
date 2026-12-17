"""Application service: creates runs, drives the LangGraph workflow in a
background thread, and applies human decisions (approve / reject / cancel).
Routers call this; it calls the graph and the repository."""

from __future__ import annotations

import logging
import secrets
import threading
import uuid
from typing import Any

from langgraph.checkpoint.memory import InMemorySaver
from langgraph.types import Command

from app.agents.approval import latest_variants
from app.agents.deps import AgentDeps
from app.agents.graph import build_graph
from app.agents.recorder import RunCancelledError, audit, now_iso, safe_error
from app.domain.compliance.guardian_rules import check_variant
from app.domain.edits import blocking_channels, edit_summary, edited_variant, gate_status
from app.domain.models import (
    Approval,
    CampaignRun,
    ChannelCopy,
    CreateRunInput,
    EvidencePack,
    RunDetail,
    RunSummary,
    Variant,
)
from app.errors import AppError, ConflictError, NotFoundError

logger = logging.getLogger(__name__)
GATE_STATUSES = ("awaiting_approval", "escalated")


class ChannelMismatchError(AppError):
    status_code = 422
    code = "validation_error"


REVIEWER = "demo-reviewer (unauthenticated)"
MARKETER = "demo-marketer (unauthenticated)"


class RunService:
    def __init__(self, deps: AgentDeps, run_in_background: bool = True) -> None:
        self._deps = deps
        self._graph = build_graph(deps, InMemorySaver())
        self._background = run_in_background
        self._decision_lock = threading.Lock()

    @property
    def repo(self) -> Any:
        return self._deps.repo

    def _config(self, run_id: str) -> Any:
        return {"configurable": {"thread_id": run_id}}

    def create(self, data: CreateRunInput) -> RunDetail:
        now = now_iso()
        run = CampaignRun(
            id=uuid.uuid4().hex[:12],
            goal=data.goal,
            controls=data.controls,
            status="running",
            provider_mode=self._deps.provider.mode,
            created_at=now,
            updated_at=now,
        )
        self.repo.create(
            RunDetail(
                run=run,
                steps=[],
                plan=None,
                evidence=None,
                variants=[],
                estimate=None,
                approval=None,
                audit=[],
            )
        )
        channels = ", ".join(data.controls.channels)
        audit(
            self.repo,
            run.id,
            MARKETER,
            "run.created",
            f"Brief submitted ({len(data.goal)} chars), channels: {channels}, "
            f"length target: {data.controls.word_target} words (Email, Instagram; "
            "Push <= 90 characters)",
        )
        if self._background:
            threading.Thread(target=self._execute, args=(run.id, None), daemon=True).start()
        else:
            self._execute(run.id, None)
        return self.get(run.id)

    def _execute(self, run_id: str, resume: dict[str, str] | None) -> None:
        payload: Any = {"run_id": run_id} if resume is None else Command(resume=resume)
        try:
            self._graph.invoke(payload, self._config(run_id))
        except RunCancelledError:
            logger.info("Run %s cancelled", run_id)
        except Exception as exc:
            logger.warning("Run %s failed: %s", run_id, type(exc).__name__)
            self._fail(run_id, safe_error(exc))

    def _fail(self, run_id: str, message: str) -> None:
        def mutate(d: RunDetail) -> None:
            if d.run.status != "cancelled":
                d.run.status = "failed"
                d.run.error = message
                d.run.updated_at = now_iso()

        self.repo.update(run_id, mutate)
        audit(self.repo, run_id, "system", "run.failed", message)

    def get(self, run_id: str) -> RunDetail:
        detail: RunDetail | None = self.repo.get(run_id)
        if detail is None:
            raise NotFoundError(f"Run {run_id} not found")
        return detail

    def list(self) -> list[RunSummary]:
        runs: list[RunSummary] = self.repo.list()
        return runs

    def _record_decision(self, run_id: str, decision: str, reason: str | None) -> None:
        approval = Approval(
            id=uuid.uuid4().hex,
            run_id=run_id,
            decision=decision,
            actor=REVIEWER,
            reason=reason,
            created_at=now_iso(),
        )

        def mutate(d: RunDetail) -> None:
            d.approval = approval

        self.repo.update(run_id, mutate)
        detail = f"Reason: {reason}" if reason else "Approved variants for simulated publish"
        audit(self.repo, run_id, REVIEWER, f"approval.{decision}", detail)

    def approve(self, run_id: str) -> RunDetail:
        with self._decision_lock:
            detail = self.get(run_id)
            status = detail.run.status
            if status not in GATE_STATUSES:
                raise ConflictError(f"Run is {status}, not awaiting approval")
            blocked = blocking_channels(latest_variants(detail))
            if status == "escalated" or blocked:
                raise ConflictError(
                    f"Hard compliance failures remain in: {', '.join(blocked) or 'drafts'}. "
                    "Edit or refine the copy, or reject."
                )
            token = secrets.token_urlsafe(32)
            self.repo.store_approval_token(run_id, token)
            self._record_decision(run_id, "approved", None)
            self._execute(run_id, {"decision": "approved", "token": token})
        return self.get(run_id)

    def reject(self, run_id: str, reason: str) -> RunDetail:
        with self._decision_lock:
            status = self.get(run_id).run.status
            if status not in ("awaiting_approval", "escalated"):
                raise ConflictError(f"Run is {status}, not awaiting approval")
            self._record_decision(run_id, "rejected", reason)
            self._execute(run_id, {"decision": "rejected"})
        return self.get(run_id)

    def refine(self, run_id: str, instruction: str) -> RunDetail:
        """Continue the same run: the Copywriter revises with the instruction, every
        layer re-runs, and the run returns to the approval gate (never auto-publishes)."""
        with self._decision_lock:
            status = self.get(run_id).run.status
            if status not in GATE_STATUSES:
                raise ConflictError(f"Run is {status}; refine is available at the approval gate")

            def mutate(d: RunDetail) -> None:
                d.run.status = "running"
                d.run.updated_at = now_iso()

            self.repo.update(run_id, mutate)
            audit(
                self.repo, run_id, REVIEWER, "run.refine_requested", f"Instruction: {instruction}"
            )
        resume = {"decision": "refine", "instruction": instruction}
        if self._background:
            threading.Thread(target=self._execute, args=(run_id, resume), daemon=True).start()
        else:
            self._execute(run_id, resume)
        return self.get(run_id)

    def _editable(self, detail: RunDetail, variant_id: str) -> Variant:
        if detail.run.status not in GATE_STATUSES:
            raise ConflictError(
                f"Run is {detail.run.status}; copy can only be edited before a decision"
            )
        previous = next((v for v in latest_variants(detail) if v.id == variant_id), None)
        if previous is not None:
            return previous
        if any(v.id == variant_id for v in detail.variants):
            raise ConflictError("Only the latest version of a variant can be edited")
        raise NotFoundError(f"Variant {variant_id} not found")

    def edit_variant(self, run_id: str, variant_id: str, copy: ChannelCopy) -> RunDetail:
        """Store a reviewer edit as the newest version and re-run layers 2-3 on it."""
        with self._decision_lock:
            detail = self.get(run_id)
            previous = self._editable(detail, variant_id)
            if copy.channel != previous.channel:
                raise ChannelMismatchError(
                    f"Edited copy is for {copy.channel}, variant is {previous.channel}"
                )
            evidence = detail.evidence or EvidencePack(queries=[], citations=[], key_facts=[])
            report = check_variant(
                copy, previous.claims, evidence, self._deps.facts, detail.run.controls.word_target
            )
            revision = 1 + max(v.revision for v in detail.variants if v.channel == copy.channel)
            new = edited_variant(
                previous,
                copy,
                report,
                new_id=uuid.uuid4().hex[:12],
                revision=revision,
                actor=REVIEWER,
                at=now_iso(),
            )

            def mutate(d: RunDetail) -> None:
                d.variants.append(new)
                d.run.status = gate_status(latest_variants(d))
                d.run.updated_at = now_iso()

            self.repo.update(run_id, mutate)
            audit(self.repo, run_id, REVIEWER, "variant.edited", edit_summary(new))
        return self.get(run_id)

    def cancel(self, run_id: str) -> RunDetail:
        status = self.get(run_id).run.status
        if status not in ("queued", "running", "awaiting_approval", "escalated"):
            raise ConflictError(f"Run is already {status}")

        def mutate(d: RunDetail) -> None:
            d.run.status = "cancelled"
            d.run.updated_at = now_iso()
            for s in d.steps:
                if s.status in ("running", "waiting"):
                    s.status = "skipped"
                    s.error = "Stopped by user"

        self.repo.update(run_id, mutate)
        audit(self.repo, run_id, REVIEWER, "run.cancelled", "Stopped by user")
        return self.get(run_id)
