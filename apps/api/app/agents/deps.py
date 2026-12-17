"""Everything an agent node may touch, injected once (no globals in agents)."""

from __future__ import annotations

from dataclasses import dataclass

from app.domain.facts import FactTable
from app.providers.base import LlmProvider
from app.rag.retriever import Retriever
from app.repositories.base import RunRepository
from app.tools.registry import ToolRegistry

MAX_REVISIONS = 2


@dataclass(frozen=True)
class AgentDeps:
    provider: LlmProvider
    retriever: Retriever
    facts: FactTable
    repo: RunRepository
    registry: ToolRegistry
    max_revisions: int = MAX_REVISIONS
