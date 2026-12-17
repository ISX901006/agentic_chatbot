"""Demo Mode provider: deterministic, offline, no API key. Simulates model
latency so the UI shows progress, and can inject schema failures for tests."""

from __future__ import annotations

import time
from collections.abc import Callable
from typing import Any, TypeVar, cast

from langchain_core.prompts import ChatPromptTemplate
from pydantic import BaseModel, ValidationError

from app.agents.schemas import CopyDraft, JudgeReport, ResearchNotes
from app.domain.models import Plan, ProviderMode
from app.providers import mock_builders

T = TypeVar("T", bound=BaseModel)

BUILDERS: dict[type[BaseModel], Callable[[dict[str, Any]], BaseModel]] = {
    Plan: mock_builders.build_plan,
    ResearchNotes: mock_builders.build_research_notes,
    CopyDraft: mock_builders.build_copy,
    JudgeReport: mock_builders.build_judge,
}


class MockProvider:
    def __init__(
        self,
        latency_ms: int = 0,
        fail_times: dict[type[BaseModel], int] | None = None,
        overrides: dict[type[BaseModel], Callable[[dict[str, Any]], BaseModel]] | None = None,
    ) -> None:
        self._latency_s = latency_ms / 1000
        self._fail_times = dict(fail_times or {})
        self._builders = {**BUILDERS, **(overrides or {})}
        self.calls: list[str] = []

    @property
    def mode(self) -> ProviderMode:
        return "demo"

    @property
    def model_name(self) -> str | None:
        return None

    def structured(
        self,
        schema: type[T],
        prompt: ChatPromptTemplate,
        variables: dict[str, str],
        context: dict[str, Any],
    ) -> T:
        self.calls.append(schema.__name__)
        prompt.format_messages(**variables)  # same template contract as the real provider
        if self._latency_s:
            time.sleep(self._latency_s)
        if self._fail_times.get(schema, 0) > 0:
            self._fail_times[schema] -= 1
            schema.model_validate({})  # raises a genuine ValidationError
            raise ValidationError.from_exception_data(schema.__name__, [])
        return cast(T, self._builders[schema](context))
