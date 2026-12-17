"""Deterministic outputs for Demo Mode, one builder per structured schema.

These are not an LLM: they assemble copy from templates and the run's own
evidence pack so every number is still cited and checked. Attempt 1 seeds one
deliberate superlative so the Guardian revision loop is visible in demos.
"""

from __future__ import annotations

from typing import Any

from app.agents.schemas import (
    ChannelJudgement,
    CopyDraft,
    EmailDraft,
    InstagramDraft,
    JudgeReport,
    PushDraft,
    ResearchNotes,
)
from app.domain.compliance.text import word_count
from app.domain.models import (
    CampaignControls,
    Channel,
    ChannelPlanItem,
    Claim,
    EvidencePack,
    KeyFact,
    Plan,
    Variant,
)
from app.providers.mock_length import FactUnit, fit_to_target, paragraphs

BATTERY = "airpods5-specs#battery"
QUICK = "airpods5-specs#quick-charge"
PRICE = "airpods5-specs#models-and-price"
ANC = "airpods5-features#active-noise-cancellation"
SEEDED_SUPERLATIVE = "The best AirPods ever"
SEED_ORDER: tuple[Channel, ...] = ("instagram", "push", "email")

ANGLES = {
    "mrt-commuter": "Reclaim a calmer ride: quieter MRT commutes without a sealed-in feel.",
    "student": "Focus between classes and on the bus, with an easy-to-carry case.",
    "young-professional": "From the morning commute to calls at your desk, one pair that keeps up.",
    "fitness": "Sweat-resistant, open-fit comfort for workouts on land.",
    "frequent-flyer": "Quieter journeys and quick top-ups between connections.",
}

KEY_FACT_TEMPLATES: tuple[tuple[str, str], ...] = (
    (
        BATTERY,
        "Wireless Charging Case model: up to 5 hours listening with ANC on, up to 22 hours with the case.",
    ),
    (
        BATTERY,
        "USB-C Charging Case model: up to 4 hours listening with ANC on, up to 20 hours with the case.",
    ),
    (QUICK, "5 minutes in the case gives about 1 hour of listening."),
    (PRICE, "US list prices: US$129 (USB-C Charging Case), US$149 (Wireless Charging Case)."),
    (ANC, "Active Noise Cancellation in an open-fit, tipless design."),
)


def occasion(goal: str) -> str:
    g = goal.lower()
    if "new year" in g or "cny" in g:
        return "this Chinese New Year"
    if "school" in g:
        return "this school term"
    if "travel" in g or "holiday" in g:
        return "for your year-end trip"
    return "this season"


def build_plan(ctx: dict[str, Any]) -> Plan:
    controls: CampaignControls = ctx["controls"]
    when = occasion(ctx["goal"])
    plan_items = [
        ChannelPlanItem(
            channel=c,
            objective={
                "email": "Explain and convert",
                "instagram": "Spark interest",
                "push": "Prompt a timely visit",
            }[c],
            key_message=f"Calmer everyday listening {when}, grounded in cited product facts.",
        )
        for c in controls.channels
    ]
    queries = [
        f"{controls.audience.replace('-', ' ')} persona needs",
        f"{when.replace('this ', '').replace('for your ', '')} seasonal campaign",
        "noise cancellation open-fit design",
        *[f"{c} channel playbook rules" for c in controls.channels],
    ]
    return Plan(
        tasks=[
            "Clarify audience angle",
            "Gather cited product facts",
            "Draft channel copy",
            "Check claims and channel rules",
            "Estimate reach",
            "Request human approval",
        ],
        audience_angle=ANGLES[controls.audience],
        channel_plan=plan_items,
        research_queries=queries[:6],
    )


def build_research_notes(ctx: dict[str, Any]) -> ResearchNotes:
    evidence: EvidencePack = ctx["evidence"]
    ids = {c.chunk_id for c in evidence.citations}
    facts = [KeyFact(statement=s, citations=[cid]) for cid, s in KEY_FACT_TEMPLATES if cid in ids]
    return ResearchNotes(key_facts=facts)


def _seeded(channel: Channel, ctx: dict[str, Any]) -> bool:
    if ctx["attempt"] != 1:
        return False
    first = next((c for c in SEED_ORDER if c in ctx["all_channels"]), None)
    return channel == first


def _email_facts(ids: set[str]) -> list[FactUnit]:
    units = [
        FactUnit(("AirPods 5 pairs Active Noise Cancellation with an open-fit, tipless design.",))
    ]
    if BATTERY in ids:
        units.append(
            FactUnit(
                (
                    "With the Wireless Charging Case model you get up to 5 hours of listening with ANC on and up to 22 hours with the case.",
                ),
                Claim(
                    text="up to 5 hours of listening with ANC on and up to 22 hours with the case (Wireless Charging Case model)",
                    citations=[BATTERY],
                ),
            )
        )
    if QUICK in ids:
        units.append(
            FactUnit(
                ("Short on time? 5 minutes in the case gives about 1 hour of listening.",),
                Claim(
                    text="5 minutes in the case gives about 1 hour of listening", citations=[QUICK]
                ),
            )
        )
    if PRICE in ids:
        units.append(
            FactUnit(
                (
                    "The USB-C Charging Case model is US$129.",
                    "The Wireless Charging Case model is US$149.",
                ),
                Claim(
                    text="USB-C Charging Case model is US$129; Wireless Charging Case model is US$149",
                    citations=[PRICE],
                ),
            )
        )
    return units


def _email(ctx: dict[str, Any], ids: set[str]) -> EmailDraft:
    when = occasion(ctx["goal"])
    target = ctx["controls"].word_target
    fitted = fit_to_target("email", target, _email_facts(ids))
    subject = (
        f"{SEEDED_SUPERLATIVE} for your ride"
        if _seeded("email", ctx)
        else f"A calmer commute {when}"
    )
    return EmailDraft(
        subject=subject[:60],
        preheader="Quiet when you want it, aware when you need it.",
        headline=f"Make room for calm {when}",
        body=paragraphs(fitted.sentences, per_paragraph=2),
        cta="Explore AirPods 5",
        claims=fitted.claims,
    )


def _instagram(ctx: dict[str, Any], ids: set[str]) -> InstagramDraft:
    hook = (
        f"{SEEDED_SUPERLATIVE} for your commute."
        if _seeded("instagram", ctx)
        else "Quieter rides, brighter starts."
    )
    facts = [
        FactUnit(
            (
                "Active Noise Cancellation meets an open-fit design, so the train hum fades while you stay comfortable.",
            )
        )
    ]
    if BATTERY in ids:
        facts.append(
            FactUnit(
                ("Up to 5 hours of listening with ANC on (Wireless Charging Case model).",),
                Claim(
                    text="Up to 5 hours of listening with ANC on (Wireless Charging Case model)",
                    citations=[BATTERY],
                ),
            )
        )
    target = ctx["controls"].word_target
    fitted = fit_to_target("instagram", target, facts, already_used=word_count(hook))
    return InstagramDraft(
        caption=f"{hook}\n{paragraphs(fitted.sentences)}",
        hashtags=["#AirPods5", "#CommuteCalm", "#NewYearNewSound"],
        alt_text="Illustration of open-fit earbuds and a charging case beside a train window",
        cta="Tap to explore",
        claims=fitted.claims,
    )


def _push(ctx: dict[str, Any], ids: set[str]) -> PushDraft:
    title = SEEDED_SUPERLATIVE if _seeded("push", ctx) else "Quiet the commute"
    if BATTERY in ids:
        body = "Up to 5 hours with ANC on (Wireless Charging Case model). See AirPods 5."
        claims = [
            Claim(
                text="Up to 5 hours with ANC on (Wireless Charging Case model)", citations=[BATTERY]
            )
        ]
    else:
        body, claims = "Active Noise Cancellation in an open-fit design. See AirPods 5.", []
    return PushDraft(title=title, body=body, cta="Open", claims=claims)


def _keep_current(ctx: dict[str, Any], channel: Channel) -> Any:
    """On a refinement the mock cannot follow free text: it keeps a passing current
    version (reviewer edits included) and re-templates a failing one."""
    current: Variant | None = ctx.get("current", {}).get(channel)
    if current is None or current.status == "failed":
        return None
    fields = current.copy_.model_dump(exclude={"channel"})
    drafts = {"email": EmailDraft, "instagram": InstagramDraft, "push": PushDraft}
    return drafts[channel](**fields, claims=current.claims)


def build_copy(ctx: dict[str, Any]) -> CopyDraft:
    evidence: EvidencePack = ctx["evidence"]
    ids = {c.chunk_id for c in evidence.citations}
    channels: list[Channel] = ctx["channels"]
    return CopyDraft(
        email=(_keep_current(ctx, "email") or _email(ctx, ids)) if "email" in channels else None,
        instagram=(_keep_current(ctx, "instagram") or _instagram(ctx, ids))
        if "instagram" in channels
        else None,
        push=(_keep_current(ctx, "push") or _push(ctx, ids)) if "push" in channels else None,
    )


def build_judge(ctx: dict[str, Any]) -> JudgeReport:
    """Labelled heuristic, not a model: length and tone keywords only."""
    judgements: list[ChannelJudgement] = []
    for channel, text in ctx["texts"].items():
        clarity = 4.5 if len(text) < 600 else 4.0
        judgements.append(
            ChannelJudgement(
                channel=channel,
                brand_voice=4.0,
                audience_fit=4.0,
                clarity=clarity,
                reasons=["Demo heuristic (no LLM): scores from length and tone rules only"],
            )
        )
    return JudgeReport(judgements=judgements)
