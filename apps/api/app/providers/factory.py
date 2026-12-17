from __future__ import annotations

from app.providers.base import LlmProvider
from app.providers.mock_provider import MockProvider
from app.settings import Settings


def build_provider(settings: Settings) -> LlmProvider:
    if settings.demo_mode:
        return MockProvider(latency_ms=settings.demo_latency_ms)
    from app.providers.openai_provider import OpenAIProvider

    return OpenAIProvider(settings)
