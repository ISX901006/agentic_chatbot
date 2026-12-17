"""Composition root: builds provider, retriever, repository, tool registry
and the run service from settings (dependency injection in one place)."""

from __future__ import annotations

from app.agents.deps import AgentDeps
from app.domain.facts import load_fact_table
from app.providers.factory import build_provider
from app.rag.knowledge import get_retriever
from app.repositories.factory import build_repository
from app.services.run_service import RunService
from app.settings import Settings
from app.tools.catalog import build_registry


def build_service(settings: Settings, run_in_background: bool = True) -> RunService:
    repo = build_repository(settings)
    retriever = get_retriever()
    facts = load_fact_table(settings.knowledge_dir / "facts.json")
    deps = AgentDeps(
        provider=build_provider(settings),
        retriever=retriever,
        facts=facts,
        repo=repo,
        registry=build_registry(retriever, facts, repo),
    )
    return RunService(deps, run_in_background=run_in_background)
