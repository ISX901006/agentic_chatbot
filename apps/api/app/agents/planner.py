"""Planner agent (LLM, structured output): brief + controls -> Plan.
Schema repair once; still invalid -> deterministic template plan (flagged)."""

from __future__ import annotations

from collections.abc import Callable

from app.agents.deps import AgentDeps
from app.agents.recorder import StepHandle, recorded_step
from app.agents.structured import SchemaFailureError, call_structured
from app.domain.models import CampaignControls, Plan, RunDetail, ValidationLayerResult
from app.prompts import planner as prompt
from app.providers.mock_builders import build_plan as template_plan


def _check_channels(controls: CampaignControls) -> Callable[[Plan], None]:
    def validate(plan: Plan) -> None:
        planned = {p.channel for p in plan.channel_plan}
        missing = [c for c in controls.channels if c not in planned]
        if missing:
            raise ValueError(f"channelPlan is missing requested channels: {missing}")

    return validate


def _keep_requested(plan: Plan, controls: CampaignControls) -> Plan:
    items = [p for p in plan.channel_plan if p.channel in controls.channels]
    return plan.model_copy(update={"channel_plan": items})


def _plan(deps: AgentDeps, handle: StepHandle, goal: str, controls: CampaignControls) -> Plan:
    variables = {
        "goal": goal,
        "channels": ", ".join(controls.channels),
        "audience": controls.audience,
        "tone": controls.tone,
    }
    context = {"goal": goal, "controls": controls}
    try:
        plan = call_structured(
            deps.provider,
            handle,
            Plan,
            prompt.PROMPT,
            variables,
            context,
            validate=_check_channels(controls),
        )
    except SchemaFailureError:
        handle.layer(
            ValidationLayerResult(
                layer=1,
                name="Schema",
                status="warn",
                details=["Fell back to the deterministic template plan"],
            )
        )
        plan = template_plan(context)
    return _keep_requested(plan, controls)


def run_planner(deps: AgentDeps, run_id: str, goal: str, controls: CampaignControls) -> Plan:
    step_input = {
        "goal": goal,
        "controls": controls.model_dump(by_alias=True),
        "promptVersion": prompt.VERSION,
    }
    with recorded_step(deps.repo, run_id, "plan", "Planner", 1, step_input) as handle:
        plan = _plan(deps, handle, goal, controls)
        handle.set_output(plan.model_dump(by_alias=True))

        def save(d: RunDetail) -> None:
            d.plan = plan

        deps.repo.update(run_id, save)
        return plan
