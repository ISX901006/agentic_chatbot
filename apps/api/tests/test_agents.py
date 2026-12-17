"""Planner / Copywriter schema validation, repair retry and fallbacks."""

from __future__ import annotations

from app.agents.schemas import CopyDraft, ResearchNotes
from app.domain.models import KeyFact, Plan
from tests.agent_harness import brief, make_deps, make_service


def test_planner_repairs_once_then_succeeds() -> None:
    svc = make_service(fail_times={Plan: 1})
    d = svc.create(brief())
    plan_step = d.steps[0]
    assert plan_step.status == "succeeded"
    assert plan_step.validation[0].status == "warn"
    assert "Repaired" in plan_step.validation[0].details[0]


def test_planner_falls_back_to_template_after_failed_repair() -> None:
    svc = make_service(fail_times={Plan: 2})
    d = svc.create(brief())
    assert d.plan is not None
    assert {p.channel for p in d.plan.channel_plan} == {"email", "instagram", "push"}
    statuses = [layer.status for layer in d.steps[0].validation]
    assert statuses == ["fail", "warn"]


def test_copywriter_invalid_after_repair_fails_run_visibly_without_fake_copy() -> None:
    svc = make_service(fail_times={CopyDraft: 2})
    d = svc.create(brief())
    assert d.run.status == "failed"
    assert d.run.error is not None and "SchemaFailureError" in d.run.error
    assert d.variants == []
    assert d.steps[-1].name == "draft" and d.steps[-1].status == "failed"


def test_copywriter_missing_requested_channel_is_a_schema_failure() -> None:
    svc = make_service(overrides={CopyDraft: lambda ctx: CopyDraft()})
    d = svc.create(brief(["push"]))
    assert d.run.status == "failed"


def test_researcher_drops_key_facts_citing_unretrieved_chunks() -> None:
    def notes(_: dict[str, object]) -> ResearchNotes:
        return ResearchNotes(
            key_facts=[
                KeyFact(statement="Up to 5 hours", citations=["airpods5-specs#battery"]),
                KeyFact(statement="Invented", citations=["nowhere#chunk"]),
            ]
        )

    svc = make_service(overrides={ResearchNotes: notes})
    d = svc.create(brief())
    assert d.evidence is not None
    assert [k.statement for k in d.evidence.key_facts] == ["Up to 5 hours"]


def test_researcher_uses_only_read_tools_and_pins_product_facts() -> None:
    svc = make_service()
    d = svc.create(brief())
    research = d.steps[1]
    assert {t.permission for t in research.tool_calls} == {"read"}
    assert d.evidence is not None
    ids = {c.chunk_id for c in d.evidence.citations}
    assert {"airpods5-specs#battery", "airpods5-specs#models-and-price"} <= ids
    assert d.evidence.retrieval_mode == "bm25"


def test_every_variant_claim_cites_evidence() -> None:
    d = make_service().create(brief())
    assert d.evidence is not None
    ids = {c.chunk_id for c in d.evidence.citations}
    for v in d.variants:
        for claim in v.claims:
            assert claim.citations and set(claim.citations) <= ids


def test_registry_exposes_only_read_tools_to_llms() -> None:
    deps = make_deps()
    assert {t.name for t in deps.registry.read_only_tools()} == {
        "search_knowledge",
        "get_fact_table",
    }
