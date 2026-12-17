"""Liveness + capability endpoints (no secrets exposed)."""

from __future__ import annotations

from fastapi import APIRouter

from app.domain.models import AppInfo, Health
from app.rag.knowledge import get_retriever
from app.settings import get_settings

router = APIRouter()


@router.get("/health", response_model=Health)
async def health() -> Health:
    mode = "demo" if get_settings().demo_mode else "openai"
    return Health(status="ok", provider_mode=mode)


@router.get("/api/info", response_model=AppInfo)
async def info() -> AppInfo:
    s = get_settings()
    return AppInfo(
        provider_mode="demo" if s.demo_mode else "openai",
        model=None if s.demo_mode else s.openai_model,
        retrieval=get_retriever().mode,
        persistence="postgres" if s.database_url.strip() else "memory",
    )
