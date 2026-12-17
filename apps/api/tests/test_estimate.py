from __future__ import annotations

from app.domain.estimate import estimate_campaign


def test_all_channels_totals_and_cost_per_thousand() -> None:
    e = estimate_campaign(["email", "instagram", "push"])
    assert [c.reach for c in e.channels] == [5_000, 100_000, 2_400]
    assert e.total_reach == 107_400
    assert e.total_media_cost_usd == 1_500.0
    assert e.cost_per_thousand_reached_usd == round(1500 / 107.4, 2) == 13.97
    assert len(e.assumptions) == 3


def test_owned_channels_only_have_no_cost_per_thousand() -> None:
    e = estimate_campaign(["push"])
    assert e.total_reach == 2_400
    assert e.total_media_cost_usd == 0
    assert e.cost_per_thousand_reached_usd is None


def test_duplicate_channels_are_counted_once() -> None:
    assert estimate_campaign(["push", "push"]).total_reach == 2_400
