from __future__ import annotations

import pytest

from app.domain.compliance.banned import check_banned
from app.domain.compliance.channel_rules import check_channel_rules
from app.domain.compliance.grounding import check_grounding
from app.domain.compliance.guardian_rules import check_variant, compliance_score, judge_layer
from app.domain.models import (
    Claim,
    EmailCopy,
    InstagramCopy,
    JudgeScore,
    PushCopy,
    Violation,
)
from tests.factories import BATTERY, PRICE, evidence, facts


@pytest.mark.parametrize(
    ("text", "rule"),
    [
        ("The best AirPods ever.", "unsupported_superlative"),
        ("World's best sound.", "unsupported_superlative"),
        ("Works like a hearing aid.", "medical_claim"),
        ("Better than Samsung.", "competitor_mention"),
        ("Fully waterproof for swimming.", "water_claim"),
        ("Only 3 left - hurry!", "dark_pattern"),
        ("Rated 5 stars by customers.", "dark_pattern"),
        ("Endorsed by Apple.", "implied_endorsement"),
        ("Reply with your phone number to win.", "pii_solicitation"),
        ("So easy even your grandma can use it.", "exclusionary_language"),
    ],
)
def test_banned_claims_are_hard_failures(text: str, rule: str) -> None:
    found = {v.rule: v.severity for v in check_banned(text)}
    assert found.get(rule) == "hard"


def test_inclusive_language_is_soft() -> None:
    assert [(v.rule, v.severity) for v in check_banned("Hey guys!")] == [
        ("inclusive_language", "soft")
    ]


def test_clean_copy_has_no_banned_hits() -> None:
    assert check_banned("Quiet the commute. Open-fit comfort for the ride home.") == []


def test_push_over_90_chars_fails_and_cta_required() -> None:
    copy = PushCopy(title="Hi", body="x" * 91, cta="")
    assert {v.rule for v in check_channel_rules(copy)} == {"push_length", "cta_missing"}


def test_email_subject_over_60_chars_fails() -> None:
    copy = EmailCopy(subject="s" * 61, preheader="p", headline="h", body="b", cta="Shop")
    assert [v.rule for v in check_channel_rules(copy)] == ["email_subject_length"]


def test_instagram_caption_must_open_with_hook() -> None:
    bad = InstagramCopy(caption="#airpods\nbody", hashtags=[], alt_text="a", cta="Tap")
    good = InstagramCopy(caption="New year, new quiet.\nMore", hashtags=[], alt_text="a", cta="Tap")
    assert [v.rule for v in check_channel_rules(bad)] == ["instagram_hook"]
    assert check_channel_rules(good) == []


def test_grounding_rejects_citations_outside_evidence() -> None:
    claims = [Claim(text="Up to 5 hours", citations=["made-up#chunk"])]
    rules = {v.rule for v in check_grounding("Up to 5 hours", claims, evidence(BATTERY))}
    assert "citation_unknown" in rules


def test_numbers_need_a_cited_claim_whose_source_contains_them() -> None:
    claims = [Claim(text="Up to 5 hours", citations=["airpods5-specs#models-and-price"])]
    found = check_grounding("Up to 5 hours", claims, evidence(BATTERY, PRICE))
    assert [v.rule for v in found] == ["numeric_uncited"]


def test_fully_grounded_numeric_copy_passes_and_product_name_is_ignored() -> None:
    claims = [Claim(text="Up to 5 hours", citations=["airpods5-specs#battery"])]
    text = "AirPods 5: up to 5 hours"
    assert check_grounding(text, claims, evidence(BATTERY)) == []


def test_compliance_score_penalises_hard_more_than_soft() -> None:
    hard = Violation(rule="a", severity="hard", message="m")
    soft = Violation(rule="b", severity="soft", message="m")
    assert compliance_score([]) == 100
    assert compliance_score([hard, soft]) == 65
    assert compliance_score([hard] * 4) == 0


def test_judge_cannot_override_hard_failure() -> None:
    perfect = JudgeScore(brand_voice=5, audience_fit=5, clarity=5, reasons=["great"])
    result, extra = judge_layer(perfect, hard_failed=True)
    assert result.status == "skipped"
    assert extra == []


def test_judge_below_threshold_is_soft_warning() -> None:
    low = JudgeScore(brand_voice=3, audience_fit=3, clarity=3, reasons=["flat"])
    result, extra = judge_layer(low, hard_failed=False)
    assert result.status == "warn"
    assert [v.severity for v in extra] == ["soft"]


DISCLAIMER = "Unofficial concept prototype. Not affiliated with or endorsed by Apple."


def _endorsement(text: str) -> list[str]:
    return [v.severity for v in check_banned(text) if v.rule == "implied_endorsement"]


@pytest.mark.parametrize(
    "text",
    [
        DISCLAIMER,
        "This campaign is not affiliated with or endorsed by Apple.",
        "Not endorsed by Apple.",
        "This is an unofficial concept and is never endorsed by Apple.",
    ],
)
def test_endorsement_disclaimers_and_negations_pass(text: str) -> None:
    assert _endorsement(text) == []


@pytest.mark.parametrize(
    "text",
    [
        "Endorsed by Apple.",
        "The official Apple campaign for the new year.",
        "Created in partnership with Apple.",
        "Sponsored by Apple for your commute.",
    ],
)
def test_positive_endorsement_claims_still_fail_hard(text: str) -> None:
    assert _endorsement(text) == ["hard"]


def test_disclaimer_does_not_hide_endorsement_claim_in_another_sentence() -> None:
    assert _endorsement(f"{DISCLAIMER} The official Apple campaign is here.") == ["hard"]


def test_copy_with_required_disclaimer_passes_layer_three() -> None:
    copy = EmailCopy(
        subject="A calmer commute",
        preheader="Quiet when you want it.",
        headline="Make room for calm",
        cta="Explore AirPods 5",
        body=f"Active Noise Cancellation in an open-fit design.\n\n{DISCLAIMER}",
    )
    report = check_variant(copy, [], evidence(BATTERY), facts())
    assert report.violations == []
    assert report.layers[2].status == "pass"
