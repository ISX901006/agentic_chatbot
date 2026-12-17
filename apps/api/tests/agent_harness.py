"""Builds AgentDeps with the deterministic mock provider for agent tests."""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

from pydantic import BaseModel

from app.agents.deps import AgentDeps
from app.domain.models import CampaignControls, CreateRunInput
from app.providers.mock_provider import MockProvider
from app.rag.knowledge import get_retriever
from app.repositories.memory import MemoryRunRepository
from app.services.run_service import RunService
from app.tools.catalog import build_registry
from tests.factories import facts

GOAL = "Promote AirPods 5 to MRT commuters in Singapore for Chinese New Year."


def make_deps(
    fail_times: dict[type[BaseModel], int] | None = None,
    overrides: dict[type[BaseModel], Callable[[dict[str, Any]], BaseModel]] | None = None,
) -> AgentDeps:
    repo = MemoryRunRepository()
    retriever = get_retriever()
    table = facts()
    return AgentDeps(
        provider=MockProvider(fail_times=fail_times, overrides=overrides),
        retriever=retriever,
        facts=table,
        repo=repo,
        registry=build_registry(retriever, table, repo),
    )


def brief(channels: list[str] | None = None, word_target: int | None = None) -> CreateRunInput:
    raw: dict[str, Any] = {
        "channels": channels or ["email", "instagram", "push"],
        "audience": "mrt-commuter",
        "tone": "playful-premium",
    }
    if word_target is not None:
        raw["wordTarget"] = word_target
    controls = CampaignControls.model_validate(raw)
    return CreateRunInput(goal=GOAL, controls=controls)


def make_service(**kwargs: Any) -> RunService:
    return RunService(make_deps(**kwargs), run_in_background=False)
