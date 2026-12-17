"""Analyst: deterministic reach / media-cost estimate (no LLM).

Every input is a stated assumption shown in the UI; nothing is measured.
"""

from __future__ import annotations

from app.domain.models import Channel, ChannelEstimate, Estimate

EMAIL_LIST_SIZE = 20_000
EMAIL_OPEN_RATE = 0.25
IG_BUDGET_USD = 1_500.0
IG_CPM_USD = 6.0
IG_FREQUENCY = 2.5
PUSH_AUDIENCE = 30_000
PUSH_OPEN_RATE = 0.08

ASSUMPTIONS: dict[Channel, str] = {
    "email": (
        f"Email: {EMAIL_LIST_SIZE:,} opted-in subscribers x {EMAIL_OPEN_RATE:.0%} open rate, "
        "owned channel (US$0 media)."
    ),
    "instagram": (
        f"Instagram: US${IG_BUDGET_USD:,.0f} paid budget at US${IG_CPM_USD:.0f} CPM, "
        f"average frequency {IG_FREQUENCY}."
    ),
    "push": (
        f"Push: {PUSH_AUDIENCE:,} opted-in app users x {PUSH_OPEN_RATE:.0%} open rate, "
        "owned channel (US$0 media)."
    ),
}


def _channel(channel: Channel) -> ChannelEstimate:
    if channel == "email":
        reach = round(EMAIL_LIST_SIZE * EMAIL_OPEN_RATE)
        return ChannelEstimate(
            channel=channel,
            reach=reach,
            media_cost_usd=0.0,
            formula=f"{EMAIL_LIST_SIZE} x {EMAIL_OPEN_RATE} = {reach}",
        )
    if channel == "instagram":
        impressions = IG_BUDGET_USD / IG_CPM_USD * 1000
        reach = round(impressions / IG_FREQUENCY)
        formula = f"{IG_BUDGET_USD:.0f} / {IG_CPM_USD:.0f} x 1000 / {IG_FREQUENCY} = {reach}"
        return ChannelEstimate(
            channel=channel, reach=reach, media_cost_usd=IG_BUDGET_USD, formula=formula
        )
    reach = round(PUSH_AUDIENCE * PUSH_OPEN_RATE)
    return ChannelEstimate(
        channel=channel,
        reach=reach,
        media_cost_usd=0.0,
        formula=f"{PUSH_AUDIENCE} x {PUSH_OPEN_RATE} = {reach}",
    )


def estimate_campaign(channels: list[Channel]) -> Estimate:
    rows = [_channel(c) for c in dict.fromkeys(channels)]
    reach = sum(r.reach for r in rows)
    cost = round(sum(r.media_cost_usd for r in rows), 2)
    cpm = round(cost / (reach / 1000), 2) if reach and cost else None
    return Estimate(
        label="Planning estimate (assumption-based, not a forecast)",
        channels=rows,
        total_reach=reach,
        total_media_cost_usd=cost,
        cost_per_thousand_reached_usd=cpm,
        assumptions=[ASSUMPTIONS[r.channel] for r in rows],
        caveat="Illustrative assumptions for planning only; no real campaign data was used.",
    )
