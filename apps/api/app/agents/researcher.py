"""Researcher agent (tools + LLM): runs read-only tools for each planned
query, builds the evidence pack, then asks the LLM for key facts. Key facts
citing chunks outside the pack are dropped (grounding)."""

from __future__ import annotations

from app.agents.deps import AgentDeps
from app.agents.recorder import StepHandle, audit, recorded_step
from app.agents.schemas import ResearchNotes
from app.agents.structured import SchemaFailureError, call_structured
from app.domain.models import (
    Citation,
    EvidencePack,
    KeyFact,
    Plan,
    RunDetail,
    ValidationLayerResult,
)
from app.prompts import researcher as prompt
from app.rag.retriever import SearchHit, SearchResult

BASELINE_QUERY = "AirPods 5 battery hours models price quick charge"
MAX_EVIDENCE = 16


def to_citation(hit: SearchHit) -> Citation:
    c = hit.chunk
    return Citation(
        chunk_id=c.chunk_id,
        doc_id=c.doc_id,
        title=f"{c.title} - {c.heading}",
        category=c.category,
        excerpt=c.text,
        source_url=c.source_url,
        keyword_score=hit.keyword_score,
        semantic_score=hit.semantic_score,
        fused_score=hit.fused_score,
    )


def format_evidence(pack: EvidencePack) -> str:
    return "\n\n".join(f"[{c.chunk_id}] {c.title}\n{c.excerpt}" for c in pack.citations)


def _search(
    deps: AgentDeps, handle: StepHandle, plan: Plan
) -> tuple[list[str], list[SearchResult]]:
    calls = [{"query": BASELINE_QUERY, "category": "product", "k": 6}]
    calls += [{"query": q, "k": 3} for q in plan.research_queries]
    results = [deps.registry.call("search_knowledge", args, handle.tool) for args in calls]
    deps.registry.call("get_fact_table", {"section": "models"}, handle.tool)
    return [str(c["query"]) for c in calls], results


def build_pack(queries: list[str], results: list[SearchResult]) -> EvidencePack:
    seen: dict[str, Citation] = {}
    for result in results:
        for hit in result.hits:
            if hit.chunk.chunk_id not in seen and len(seen) < MAX_EVIDENCE:
                seen[hit.chunk.chunk_id] = to_citation(hit)
    hybrid = all(r.mode == "hybrid" for r in results)
    reason = next((r.fallback_reason for r in results if r.fallback_reason), None)
    return EvidencePack(
        queries=queries,
        citations=list(seen.values()),
        key_facts=[],
        retrieval_mode="hybrid" if hybrid else "bm25",
        fallback_reason=reason,
    )


def _key_facts(
    deps: AgentDeps, handle: StepHandle, plan: Plan, pack: EvidencePack
) -> list[KeyFact]:
    variables = {"angle": plan.audience_angle, "evidence": format_evidence(pack)}
    try:
        notes = call_structured(
            deps.provider, handle, ResearchNotes, prompt.PROMPT, variables, {"evidence": pack}
        )
    except SchemaFailureError:
        return []
    ids = {c.chunk_id for c in pack.citations}
    kept = [k for k in notes.key_facts if k.citations and set(k.citations) <= ids]
    dropped = len(notes.key_facts) - len(kept)
    status = "warn" if dropped else "pass"
    detail = f"{len(kept)} key facts kept, {dropped} dropped for citing chunks outside the evidence"
    handle.layer(ValidationLayerResult(layer=2, name="Grounding", status=status, details=[detail]))
    return kept


def run_researcher(deps: AgentDeps, run_id: str, plan: Plan) -> EvidencePack:
    step_input = {"queries": plan.research_queries, "promptVersion": prompt.VERSION}
    with recorded_step(deps.repo, run_id, "research", "Researcher", 1, step_input) as handle:
        queries, results = _search(deps, handle, plan)
        pack = build_pack(queries, results)
        pack.key_facts = _key_facts(deps, handle, plan, pack)
        handle.set_output(
            {
                "citations": len(pack.citations),
                "keyFacts": len(pack.key_facts),
                "retrievalMode": pack.retrieval_mode,
                "fallbackReason": pack.fallback_reason,
            }
        )

        def save(d: RunDetail) -> None:
            d.evidence = pack

        deps.repo.update(run_id, save)
    tools = len(handle.step.tool_calls)
    audit(
        deps.repo,
        run_id,
        "Researcher",
        "tools.read",
        f"{tools} read-only tool calls; {len(pack.citations)} chunks in evidence",
    )
    return pack
