from __future__ import annotations

from app.repositories.base import RunRepository
from app.repositories.memory import MemoryRunRepository
from app.settings import Settings


def build_repository(settings: Settings) -> RunRepository:
    if settings.database_url.strip():
        from app.repositories.sql import SqlRunRepository

        url = settings.database_url.replace("postgresql://", "postgresql+pg8000://", 1)
        url = url.replace("postgres://", "postgresql+pg8000://", 1)
        return SqlRunRepository(url)
    return MemoryRunRepository()
