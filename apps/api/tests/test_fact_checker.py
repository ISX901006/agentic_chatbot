from __future__ import annotations

import pytest

from app.domain.compliance.facts_check import check_facts, model_in_sentence
from tests.factories import facts


def rules(text: str) -> list[str]:
    return [v.rule for v in check_facts(text, facts()) if v.severity == "hard"]


def test_thirty_hours_battery_claim_fails() -> None:
    assert rules("Enjoy 30 hours battery on every commute.") == ["fact_battery"]


def test_correct_model_specific_battery_figure_passes() -> None:
    text = "Up to 5 hours of listening with ANC on with the Wireless Charging Case."
    assert check_facts(text, facts()) == []


def test_figure_from_the_other_model_fails() -> None:
    assert rules("Up to 5 hours with ANC on with the USB-C Charging Case.") == ["fact_battery"]


def test_model_specific_figure_without_model_is_soft_warning() -> None:
    found = check_facts("Up to 22 hours with the case.", facts())
    assert [(v.rule, v.severity) for v in found] == [("fact_battery_model", "soft")]


def test_quick_charge_one_hour_is_allowed_with_minutes() -> None:
    assert check_facts("5 minutes in the case gives about 1 hour of listening.", facts()) == []


@pytest.mark.parametrize(
    ("text", "rule"),
    [
        ("Just US$99 for AirPods 5.", "fact_price"),
        ("US$149 with the USB-C Charging Case.", "fact_price"),
        ("Now S$199 in Singapore.", "fact_price_local"),
        ("Rated IPX4 for workouts.", "fact_ip_rating"),
        ("Powered by the H1 chip.", "fact_chip"),
        ("Only 5 g per earbud.", "fact_weight"),
        ("Bluetooth 5.0 inside.", "fact_bluetooth"),
        ("Made with 60% recycled content.", "fact_percentage"),
        ("Save 20% this week.", "fact_percentage"),
    ],
)
def test_wrong_specs_fail(text: str, rule: str) -> None:
    assert rule in rules(text)


def test_correct_specs_pass() -> None:
    text = (
        "US$129 with the USB-C Charging Case. H2 chip. IP57. 4.3 g per earbud. "
        "Bluetooth 5.3. 40% recycled content and 100% fiber-based packaging."
    )
    assert check_facts(text, facts()) == []


def test_us_dollar_is_not_mistaken_for_singapore_dollar() -> None:
    assert "fact_price_local" not in rules("US$149 with the Wireless Charging Case.")


def test_longest_alias_wins_for_model_detection() -> None:
    assert model_in_sentence("the Wireless Charging Case model", facts()) == "wireless"
    assert model_in_sentence("the USB-C Charging Case", facts()) == "standard"
    assert model_in_sentence("AirPods 5", facts()) is None
