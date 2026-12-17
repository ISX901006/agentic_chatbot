"""Brand Guardian (hybrid): deterministic layers 2-3 for every draft, then
ONE LLM-as-judge call for drafts without hard failures (layer 4). Judge
scores can never override a hard failure. Returns the failing channels."""

from __future__ import annotations

import json

from app.agents.deps import AgentDeps
from app.agents.recorder import StepHandle, audit, recorded_step
from app.agents.schemas import JudgeReport
from app.agents.structured import SchemaFailureError, call_structured
from app.domain.compliance.guardian_rules import (
    DeterministicReport,
    check_variant,
    compliance_score,
    human_layer,
    judge_layer,
)
from app.domain.compliance.text import copy_text
from app.domain.models import (
    CampaignControls,
    Channel,
    EvidencePack,
    JudgeScore,
    RunDetail,
    ValidationLayerResult,
    Variant,
)
from app.prompts import judge as prompt

STATUS_RANK = {"fail": 3, "warn": 2, "pass": 1, "pending": 0, "skipped": 0}


def _judge(
    deps: AgentDeps, handle: StepHandle, controls: CampaignControls, drafts: list[Variant]
) -> dict[Channel, JudgeScore]:
    if not drafts:
        return {}
    texts = {v.channel: copy_text(v.copy_) for v in drafts}
    variables = {"audience": controls.audience, "tone": controls.tone, "drafts": json.dumps(texts)}
    try:
        report = call_structured(
            deps.provider, handle, JudgeReport, prompt.PROMPT, variables, {"texts": texts}
        )
    except SchemaFailureError:
        return {}
    return {
        j.channel: JudgeScore(
            brand_voice=j.brand_voice,
            audience_fit=j.audience_fit,
            clarity=j.clarity,
            reasons=j.reasons,
        )
        for j in report.judgements
        if j.channel in texts
    }


def finalise(variant: Variant, report: DeterministicReport, judge: JudgeScore | None) -> Variant:
    j_layer, extra = judge_layer(judge, report.hard_failed)
    violations = report.violations + extra
    layers = [*report.layers, j_layer, human_layer("pending", "Awaiting reviewer decision")]
    return variant.model_copy(
        update={
            "violations": violations,
            "validation": layers,
            "judge": None if report.hard_failed else judge,
            "compliance_score": compliance_score(violations),
            "status": "failed" if report.hard_failed else "passed",
        }
    )


def aggregate_layers(variants: list[Variant]) -> list[ValidationLayerResult]:
    merged: dict[int, ValidationLayerResult] = {}
    for v in variants:
        for layer in v.validation:
            prefixed = [f"{v.channel}: {d}" for d in layer.details]
            cur = merged.get(layer.layer)
            if cur is None:
                merged[layer.layer] = layer.model_copy(update={"details": prefixed})
                continue
            worst = max(cur.status, layer.status, key=lambda s: STATUS_RANK[s])
            merged[layer.layer] = cur.model_copy(
                update={"status": worst, "details": cur.details + prefixed}
            )
    return [merged[k] for k in sorted(merged) if 2 <= k <= 4]


def run_guardian(
    deps: AgentDeps,
    run_id: str,
    controls: CampaignControls,
    evidence: EvidencePack,
    drafts: list[Variant],
    attempt: int,
) -> list[Channel]:
    step_input = {
        "variants": [v.id for v in drafts],
        "wordTarget": controls.word_target,
        "promptVersion": prompt.VERSION,
    }
    with recorded_step(deps.repo, run_id, "guard", "Brand Guardian", attempt, step_input) as handle:
        reports = {
            v.id: check_variant(v.copy_, v.claims, evidence, deps.facts, controls.word_target)
            for v in drafts
        }
        clean = [v for v in drafts if not reports[v.id].hard_failed]
        judges = _judge(deps, handle, controls, clean)
        final = [finalise(v, reports[v.id], judges.get(v.channel)) for v in drafts]
        for layer in aggregate_layers(final):
            handle.layer(layer)
        failing = [v.channel for v in final if v.status == "failed"]
        handle.set_output(
            {"failing": failing, "scores": {v.channel: v.compliance_score for v in final}}
        )

        def save(d: RunDetail) -> None:
            d.variants.extend(final)
            d.run.revision_count = attempt - 1

        deps.repo.update(run_id, save)
    if failing:
        audit(
            deps.repo,
            run_id,
            "Brand Guardian",
            "guardian.hard_failure",
            f"Attempt {attempt}: hard failures in {', '.join(failing)}",
        )
    return failing
