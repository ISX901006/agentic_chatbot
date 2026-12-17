"""Human approval gate (layer 5) and the publish step.

`approval_node` runs again from the top when the graph resumes (LangGraph
interrupt semantics), so everything before `interrupt()` is idempotent.
"""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

from app.agents.deps import AgentDeps
from app.agents.recorder import audit, now_iso, recorded_step
from app.domain.compliance.guardian_rules import human_layer
from app.domain.models import RunDetail, RunStep, Variant

Interrupt = Callable[[Any], Any]


def latest_variants(d: RunDetail) -> list[Variant]:
    latest: dict[str, Variant] = {}
    for v in d.variants:
        latest[v.channel] = v
    return list(latest.values())


def _gate_open(d: RunDetail) -> bool:
    return any(s.name == "approval" and s.status == "waiting" for s in d.steps)


def _open_gate(deps: AgentDeps, run_id: str, escalated: bool) -> None:
    detail = deps.repo.get(run_id)
    if detail is not None and _gate_open(detail):
        return  # resumed after interrupt(): gate already open

    def mutate(d: RunDetail) -> None:
        if _gate_open(d):
            return
        round_no = 1 + sum(1 for s in d.steps if s.name == "approval")
        d.run.status = "escalated" if escalated else "awaiting_approval"
        d.run.updated_at = now_iso()
        note = "Escalated: hard failures remain after 2 revisions" if escalated else "Ready"
        d.steps.append(
            RunStep(
                id=f"{run_id}-approval-{round_no}",
                run_id=run_id,
                name="approval",
                agent="Human reviewer",
                attempt=round_no,
                status="waiting",
                started_at=now_iso(),
                input={"note": note},
            )
        )

    deps.repo.update(run_id, mutate)
    action = "run.escalated" if escalated else "run.awaiting_approval"
    audit(deps.repo, run_id, "system", action, "Waiting for a human decision")


def _close_step(d: RunDetail, decision: str) -> None:
    for s in d.steps:
        if s.name == "approval" and s.status == "waiting":
            s.status = "succeeded"
            s.finished_at = now_iso()
            s.output = {"decision": decision}


def _close_gate(deps: AgentDeps, run_id: str, decision: str) -> None:
    approved = decision == "approved"
    if decision == "refine":  # back to the Copywriter: no verdict on the variants
        deps.repo.update(run_id, lambda d: _close_step(d, decision))
        return

    def mutate(d: RunDetail) -> None:
        latest = {v.id for v in latest_variants(d)}
        for v in d.variants:
            if v.id in latest and (v.status == "passed" or not approved):
                v.status = "approved" if approved else "rejected"
                detail = f"{decision.capitalize()} by reviewer"
                v.validation = [*v.validation[:4], human_layer(decision, detail)]
        _close_step(d, decision)
        if not approved:
            d.run.status = "rejected"
        d.run.updated_at = now_iso()

    deps.repo.update(run_id, mutate)


def approval_node(
    deps: AgentDeps, run_id: str, escalated: bool, interrupt: Interrupt
) -> dict[str, str]:
    _open_gate(deps, run_id, escalated)
    resume: dict[str, str] = interrupt({"runId": run_id, "escalated": escalated})
    _close_gate(deps, run_id, resume["decision"])
    return resume


def publish_node(deps: AgentDeps, run_id: str, token: str) -> None:
    with recorded_step(deps.repo, run_id, "publish", "Publisher", 1, {"simulated": True}) as h:
        detail = deps.repo.get(run_id)
        assert detail is not None
        ids = [v.id for v in detail.variants if v.status == "approved"]
        result = deps.registry.call(
            "publish_campaign", {"run_id": run_id, "variant_ids": ids}, h.tool, approval_token=token
        )
        h.set_output({"result": result})

        def done(d: RunDetail) -> None:
            d.run.status = "published"
            d.run.updated_at = now_iso()

        deps.repo.update(run_id, done)
