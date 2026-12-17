"""Concrete LangChain tools (StructuredTool + Pydantic args schemas)."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

from langchain_core.tools import StructuredTool
from pydantic import BaseModel, Field

from app.domain.facts import FactTable
from app.domain.models import AuditEntry, RunDetail
from app.rag.retriever import Retriever, SearchResult
from app.repositories.base import RunRepository
from app.tools.registry import ToolRegistry


class SearchKnowledgeArgs(BaseModel):
    query: str = Field(min_length=2, max_length=200, description="Keyword search query")
    category: str | None = Field(default=None, description="Optional metadata category filter")
    k: int = Field(default=4, ge=1, le=8)


class GetFactTableArgs(BaseModel):
    section: str = Field(default="all", description="'all', 'models' or 'shared'")


class PublishArgs(BaseModel):
    run_id: str
    variant_ids: list[str] = Field(min_length=1)


def _search_summary(result: SearchResult) -> str:
    ids = ", ".join(h.chunk.chunk_id for h in result.hits) or "no hits"
    return f"{len(result.hits)} hits ({result.mode}): {ids}"


def _publish(repo: RunRepository, run_id: str, variant_ids: list[str]) -> str:
    """Simulated publish: marks variants published and writes an audit entry."""
    now = datetime.now(UTC).isoformat()

    def mutate(d: RunDetail) -> None:
        for v in d.variants:
            if v.id in variant_ids:
                v.status = "published"
        d.audit.append(
            AuditEntry(
                id=f"{run_id}-publish",
                run_id=run_id,
                actor="system",
                action="campaign.published",
                detail=f"Simulated publish of {len(variant_ids)} variant(s); no external send.",
                created_at=now,
            )
        )

    repo.update(run_id, mutate)
    return f"Simulated publish of {len(variant_ids)} variant(s)"


def build_registry(retriever: Retriever, facts: FactTable, repo: RunRepository) -> ToolRegistry:
    registry = ToolRegistry(repo)

    def search_knowledge(query: str, category: str | None = None, k: int = 4) -> SearchResult:
        return retriever.search(query, k=k, category=category)

    def get_fact_table(section: str = "all") -> dict[str, Any]:
        data = facts.model_dump(by_alias=True)
        return data if section == "all" else {section: data.get(section)}

    def publish_campaign(run_id: str, variant_ids: list[str]) -> str:
        return _publish(repo, run_id, variant_ids)

    registry.register(
        StructuredTool.from_function(
            search_knowledge,
            name="search_knowledge",
            args_schema=SearchKnowledgeArgs,
            description="Search the AirPods 5 knowledge base (read-only).",
        ),
        "read",
        _search_summary,
    )
    registry.register(
        StructuredTool.from_function(
            get_fact_table,
            name="get_fact_table",
            args_schema=GetFactTableArgs,
            description="Return the verified fact table (read-only).",
        ),
        "read",
        lambda r: f"Fact table version {facts.version}",
    )
    registry.register(
        StructuredTool.from_function(
            publish_campaign,
            name="publish_campaign",
            args_schema=PublishArgs,
            description="Publish approved variants (simulated). Requires human approval.",
        ),
        "write",
    )
    return registry
