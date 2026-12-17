"""Analyst: deterministic estimate only (no LLM)."""

from __future__ import annotations

from app.agents.deps import AgentDeps
from app.agents.recorder import recorded_step
from app.domain.estimate import estimate_campaign
from app.domain.models import CampaignControls, Estimate, RunDetail


def run_analyst(deps: AgentDeps, run_id: str, controls: CampaignControls) -> Estimate:
    with recorded_step(
        deps.repo, run_id, "estimate", "Analyst", 1, {"channels": controls.channels}
    ) as h:
        estimate = estimate_campaign(controls.channels)
        h.set_output(estimate.model_dump(by_alias=True))

        def save(d: RunDetail) -> None:
            d.estimate = estimate

        deps.repo.update(run_id, save)
        return estimate
