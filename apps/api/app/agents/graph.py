"""The campaign workflow as a LangGraph StateGraph. Read this file to
understand the orchestration: control flow is deterministic Python (edges
and routing functions), not an LLM deciding the route.

    START -> plan -> research -> draft -> guard --(hard failures, revisions left)--> draft
                                             \\--(pass | escalate)--> estimate -> approval
    approval --interrupt() waits for a human--> (approved) publish -> END | (rejected) END
                                               \\--(refine + instruction)--> draft (same run)

- Revision loop: at most `max_revisions` (2) redrafts of failing channels; then the
  run is escalated to the human with the violations shown (cannot be approved).
- Human gate: `approval` calls `interrupt()`; the API resumes it with
  Command(resume={"decision": ..., "token": ...}). Only then can `publish` run,
  and the tool registry verifies the single-use approval token itself.
- Refinement: the reviewer can resume the gate with an instruction instead of a
  verdict. All channels go back to the Copywriter with the current copy (reviewer
  edits included), the Guardian findings and the instruction; every layer re-runs
  and the run returns to the gate. It never publishes without a new approval.
- Every node records a RunStep (see recorder.py); state holds routing data only;
  the run aggregate lives in the repository.
"""

from __future__ import annotations

from typing import Any, Literal, TypedDict

from langgraph.checkpoint.base import BaseCheckpointSaver
from langgraph.graph import END, START, StateGraph
from langgraph.graph.state import CompiledStateGraph
from langgraph.types import interrupt

from app.agents.analyst import run_analyst
from app.agents.approval import approval_node, latest_variants, publish_node
from app.agents.copywriter import Refinement, run_copywriter
from app.agents.deps import AgentDeps
from app.agents.guardian import run_guardian
from app.agents.planner import run_planner
from app.agents.recorder import ensure_not_cancelled
from app.agents.researcher import run_researcher
from app.domain.models import Channel, RunDetail, Variant

Verdict = Literal["pass", "revise", "escalate"]


class GraphState(TypedDict, total=False):
    run_id: str
    attempt: int
    pending: list[Channel]
    drafts: list[dict[str, Any]]
    feedback: dict[str, list[str]]
    failing: list[Channel]
    verdict: Verdict
    decision: str
    token: str
    instruction: str
    base_attempt: int


def _detail(deps: AgentDeps, state: GraphState) -> RunDetail:
    ensure_not_cancelled(deps.repo, state["run_id"])
    detail = deps.repo.get(state["run_id"])
    assert detail is not None
    return detail


def _feedback(variants: list[Variant], failing: list[Channel]) -> dict[str, list[str]]:
    return {
        v.channel: [f"{x.rule}: {x.message}" for x in v.violations if x.severity == "hard"]
        for v in variants
        if v.channel in failing
    }


def build_nodes(deps: AgentDeps) -> dict[str, Any]:
    def plan(state: GraphState) -> GraphState:
        d = _detail(deps, state)
        run_planner(deps, d.run.id, d.run.goal, d.run.controls)
        return _first_round(d.run.controls.channels)

    def research(state: GraphState) -> GraphState:
        d = _detail(deps, state)
        assert d.plan is not None
        run_researcher(deps, d.run.id, d.plan)
        return {}

    def draft(state: GraphState) -> GraphState:
        d = _detail(deps, state)
        assert d.plan is not None and d.evidence is not None
        variants = run_copywriter(
            deps,
            d.run.id,
            d.run.goal,
            d.run.controls,
            d.plan,
            d.evidence,
            state["pending"],
            state["attempt"],
            state.get("feedback", {}),
            _refinement(d, state),
        )
        return {"drafts": [v.model_dump(by_alias=True) for v in variants]}

    def guard(state: GraphState) -> GraphState:
        d = _detail(deps, state)
        assert d.evidence is not None
        drafts = [Variant.model_validate(v) for v in state["drafts"]]
        attempt = state["attempt"]
        failing = run_guardian(deps, d.run.id, d.run.controls, d.evidence, drafts, attempt)
        if not failing:
            return {"failing": [], "verdict": "pass"}
        # Revision budget counts from the start of the run or of the latest refinement.
        if attempt - state.get("base_attempt", 1) < deps.max_revisions:
            latest = deps.repo.get(d.run.id)
            variants = latest.variants if latest else []
            return {
                "failing": failing,
                "verdict": "revise",
                "pending": failing,
                "attempt": attempt + 1,
                "feedback": _feedback(variants[-len(drafts) :], failing),
            }
        return {"failing": failing, "verdict": "escalate"}

    def estimate(state: GraphState) -> GraphState:
        d = _detail(deps, state)
        run_analyst(deps, d.run.id, d.run.controls)
        return {}

    def approval(state: GraphState) -> GraphState:
        resume = approval_node(deps, state["run_id"], bool(state.get("failing")), interrupt)
        if resume["decision"] == "refine":
            return _refine_state(deps, state["run_id"], resume.get("instruction", ""))
        return {"decision": resume["decision"], "token": resume.get("token", "")}

    def publish(state: GraphState) -> GraphState:
        publish_node(deps, state["run_id"], state.get("token", ""))
        return {"token": ""}

    return {
        "plan": plan,
        "research": research,
        "draft": draft,
        "guard": guard,
        "estimate": estimate,
        "approval": approval,
        "publish": publish,
    }


def _first_round(channels: list[Channel]) -> GraphState:
    return {"attempt": 1, "base_attempt": 1, "pending": list(channels), "feedback": {}}


def _refinement(d: RunDetail, state: GraphState) -> Refinement | None:
    instruction = state.get("instruction", "")
    if not instruction:
        return None
    return Refinement(instruction=instruction, current={v.channel: v for v in latest_variants(d)})


def _refine_state(deps: AgentDeps, run_id: str, instruction: str) -> GraphState:
    """Redraft every channel as the next attempt, with a fresh revision budget."""
    d = deps.repo.get(run_id)
    assert d is not None
    latest = latest_variants(d)
    attempt = 1 + max((v.revision for v in d.variants), default=0)
    return {
        "decision": "refine",
        "instruction": instruction,
        "pending": list(d.run.controls.channels),
        "attempt": attempt,
        "base_attempt": attempt,
        "feedback": _feedback(latest, [v.channel for v in latest if v.status == "failed"]),
        "failing": [],
    }


def route_after_guard(state: GraphState) -> Literal["draft", "estimate"]:
    return "draft" if state.get("verdict") == "revise" else "estimate"


def route_after_approval(state: GraphState) -> Literal["publish", "draft", "__end__"]:
    decision = state.get("decision")
    if decision == "approved":
        return "publish"
    return "draft" if decision == "refine" else "__end__"


def build_graph(deps: AgentDeps, checkpointer: BaseCheckpointSaver[Any]) -> CompiledStateGraph[Any]:
    graph = StateGraph(GraphState)
    for name, fn in build_nodes(deps).items():
        graph.add_node(name, fn)
    graph.add_edge(START, "plan")
    graph.add_edge("plan", "research")
    graph.add_edge("research", "draft")
    graph.add_edge("draft", "guard")
    graph.add_conditional_edges("guard", route_after_guard, ["draft", "estimate"])
    graph.add_edge("estimate", "approval")
    graph.add_conditional_edges("approval", route_after_approval, ["publish", "draft", END])
    graph.add_edge("publish", END)
    return graph.compile(checkpointer=checkpointer)
