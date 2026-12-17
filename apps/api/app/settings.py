"""Typed settings loaded from environment / apps/api/.env (pydantic-settings).

Secrets are read here only and never logged. A blank OPENAI_API_KEY or unset
OPENAI_MODEL selects Demo Mode (deterministic mock provider, BM25-only).
"""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from pydantic import SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

API_ROOT = Path(__file__).resolve().parent.parent
REPO_ROOT = API_ROOT.parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=API_ROOT / ".env", extra="ignore")

    openai_api_key: SecretStr = SecretStr("")
    openai_model: str = ""
    openai_embedding_model: str = "text-embedding-3-small"
    openai_temperature: float | None = None
    database_url: str = ""
    cors_origins: str = "http://localhost:3000"
    knowledge_dir: Path = REPO_ROOT / "knowledge"
    rate_limit_per_minute: int = 5
    demo_latency_ms: int = 700
    step_timeout_s: float = 60.0

    @field_validator("openai_temperature", mode="before")
    @classmethod
    def _blank_is_unset(cls, value: object) -> object:
        return None if isinstance(value, str) and not value.strip() else value

    @property
    def demo_mode(self) -> bool:
        return not (self.openai_api_key.get_secret_value().strip() and self.openai_model.strip())

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
