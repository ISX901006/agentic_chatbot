"""OpenAIProvider construction (no network). Reasoning models such as
gpt-6.1-terra reject sampling parameters, so none may be sent."""

from __future__ import annotations

from app.providers.openai_provider import OpenAIProvider
from app.settings import Settings

REJECTED = ("temperature", "top_p", "logprobs", "reasoning_effort")


def _provider() -> OpenAIProvider:
    return OpenAIProvider(Settings(openai_api_key="sk-test-dummy", openai_model="gpt-6.1-terra"))


def test_no_sampling_parameters_are_sent() -> None:
    chat = _provider()._chat
    params = chat._default_params
    assert [p for p in REJECTED if params.get(p) is not None] == []
    assert chat.temperature is None


def test_provider_reports_configured_model() -> None:
    provider = _provider()
    assert provider.model_name == "gpt-6.1-terra"
    assert provider.mode == "openai"
