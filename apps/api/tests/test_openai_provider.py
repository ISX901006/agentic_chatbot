"""OpenAIProvider construction (no network): temperature is optional so models
that only accept their default temperature are not broken."""

from __future__ import annotations

import pytest

from app.providers.openai_provider import OpenAIProvider
from app.settings import Settings


def _settings(**extra: object) -> Settings:
    return Settings(openai_api_key="sk-test-dummy", openai_model="gpt-6.1-terra", **extra)


def test_temperature_not_sent_by_default() -> None:
    provider = OpenAIProvider(_settings())
    assert provider._chat.temperature is None
    assert "temperature" not in provider._chat._default_params
    assert provider.model_name == "gpt-6.1-terra"
    assert provider.mode == "openai"


def test_temperature_sent_when_configured() -> None:
    provider = OpenAIProvider(_settings(openai_temperature=0.4))
    assert provider._chat.temperature == pytest.approx(0.4)


def test_blank_temperature_env_means_unset(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("OPENAI_TEMPERATURE", "")
    assert Settings().openai_temperature is None
