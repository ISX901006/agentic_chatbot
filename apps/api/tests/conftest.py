from __future__ import annotations

import os

import pytest

# Tests always run in Demo Mode, whatever the developer's local .env holds.
os.environ["OPENAI_API_KEY"] = ""
os.environ["OPENAI_MODEL"] = ""
os.environ["DATABASE_URL"] = ""
os.environ["DEMO_LATENCY_MS"] = "0"
os.environ["RATE_LIMIT_PER_MINUTE"] = "1000"


@pytest.fixture(autouse=True)
def _clear_settings_cache() -> None:
    from app.settings import get_settings

    get_settings.cache_clear()
