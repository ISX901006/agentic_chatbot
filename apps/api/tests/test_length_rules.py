"""Output length target: range maths, the Guardian length rule (incl. the Push
cap case), the API contract and the end-to-end Demo Mode run per target."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.domain.compliance.guardian_rules import check_variant
from app.domain.compliance.length_rules import (
    WordRange,
    check_length,
    length_brief,
    word_range,
)
from app.domain.compliance.text import word_count
from app.domain.models import (
    CampaignControls,
    EmailCopy,
    InstagramCopy,
    PushCopy,
)
from app.main import create_app
from tests.agent_harness import GOAL, brief, make_service
from tests.factories import evidence, facts


def words(n: int) -> str:
    return " ".join(["calm"] * n)


def email(body: str) -> EmailCopy:
    return EmailCopy(subject="A calmer commute", preheader="p", headline="h", body=body, cta="Go")


def instagram(caption: str) -> InstagramCopy:
    return InstagramCopy(caption=caption, hashtags=[], alt_text="alt", cta="Tap")


@pytest.mark.parametrize(
    ("channel", "target", "expected"),
    [
        ("email", 50, WordRange(35, 65)),
        ("email", 150, WordRange(105, 195)),
        ("email", 400, WordRange(280, 500)),  # +30% (520) capped by the email max (500)
        ("instagram", 250, WordRange(175, 300)),  # +30% (325) capped by the caption max (300)
        ("instagram", 400, WordRange(280, 300)),
    ],
)
def test_word_range_is_target_plus_minus_30_percent_capped_by_channel_max(
    channel: str, target: int, expected: WordRange
) -> None:
    assert word_range(channel, target) == expected  # type: ignore[arg-type]


def test_push_has_no_word_target() -> None:
    assert word_range("push", 400) is None


def test_word_count_ignores_standalone_punctuation() -> None:
    assert word_count("Quiet rides — brighter starts.\n\nUS$129 today") == 6


def test_email_body_within_range_passes_and_outside_fails_hard() -> None:
    assert check_length(email(words(150)), 150) == []
    short = check_length(email(words(104)), 150)
    long = check_length(email(words(196)), 150)
    assert [(v.rule, v.severity) for v in short] == [("length_below_target", "hard")]
    assert [(v.rule, v.severity) for v in long] == [("length_above_target", "hard")]
    assert "104 words; target 150 words allows 105-195" in short[0].message


def test_instagram_caption_is_capped_by_channel_max_even_when_target_allows_more() -> None:
    # 320 words is within 400 +/- 30%, but above the 300-word caption cap.
    violations = check_length(instagram(words(320)), 400)
    assert [v.rule for v in violations] == ["length_above_target"]
    assert check_length(instagram(words(290)), 400) == []


@pytest.mark.parametrize("target", [50, 100, 150, 250, 400])
def test_push_never_fails_for_not_reaching_the_word_target(target: int) -> None:
    push = PushCopy(title="Quiet the commute", body="See AirPods 5.", cta="Open")
    assert check_length(push, target) == []
    report = check_variant(push, [], evidence(), facts(), word_target=target)
    assert not report.hard_failed


def test_push_still_fails_its_90_character_cap_whatever_the_word_target() -> None:
    push = PushCopy(title="Quiet", body="x" * 91, cta="Open")
    report = check_variant(push, [], evidence(), facts(), word_target=400)
    assert [v.rule for v in report.violations] == ["push_length"]


def test_guardian_layer_3_reports_length_violation() -> None:
    report = check_variant(email(words(10)), [], evidence(), facts(), word_target=150)
    assert report.hard_failed
    assert report.layers[2].status == "fail"
    assert any("length_below_target" in d for d in report.layers[2].details)


def test_length_brief_lists_each_requested_channel() -> None:
    text = length_brief(["email", "push"], 100)
    assert "email (email body): about 100 words, 70-130 accepted" in text
    assert "push: no word target; body <= 90 characters" in text


def test_controls_default_to_150_and_reject_unlisted_targets() -> None:
    base = {"channels": ["email"], "audience": "student", "tone": "energetic"}
    assert CampaignControls.model_validate(base).word_target == 150
    with pytest.raises(ValidationError):
        CampaignControls.model_validate({**base, "wordTarget": 120})


@pytest.mark.parametrize("target", [50, 100, 150, 250, 400])
def test_demo_run_meets_each_target_and_only_revises_the_seeded_superlative(target: int) -> None:
    d = make_service().create(brief(word_target=target))
    assert d.run.status == "awaiting_approval"
    assert d.run.revision_count == 1
    final = [v for v in d.variants if v.status == "passed"]
    assert {v.channel for v in final} == {"email", "instagram", "push"}
    every_rule = {x.rule for v in d.variants for x in v.violations}
    assert not any(rule.startswith("length") for rule in every_rule)


def test_api_accepts_word_target_and_records_it_in_audit_and_steps() -> None:
    client = TestClient(create_app(run_in_background=False))
    body = {
        "goal": GOAL,
        "controls": {
            "channels": ["email", "push"],
            "audience": "mrt-commuter",
            "tone": "playful-premium",
            "wordTarget": 250,
        },
    }
    res = client.post("/api/runs", json=body)
    assert res.status_code == 201, res.text
    data = res.json()
    assert data["run"]["controls"]["wordTarget"] == 250
    created = next(a for a in data["audit"] if a["action"] == "run.created")
    assert "length target: 250 words" in created["detail"]
    draft = next(s for s in data["steps"] if s["name"] == "draft")
    assert draft["input"]["wordTarget"] == 250
    rejected = client.post(
        "/api/runs", json={**body, "controls": {**body["controls"], "wordTarget": 999}}
    )
    assert rejected.status_code == 422
