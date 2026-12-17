"""Run controllers: parse + validate (Pydantic), delegate to the service."""

from __future__ import annotations

from fastapi import APIRouter, Request

from app.domain.models import CreateRunInput, RejectInput, RunDetail, RunList
from app.services.fixture_service import FixtureRunService
from app.settings import get_settings

router = APIRouter(prefix="/api/runs", tags=["runs"])


def _service(request: Request) -> FixtureRunService:
    service: FixtureRunService = request.app.state.run_service
    return service


@router.post("", response_model=RunDetail, status_code=201)
async def create_run(body: CreateRunInput, request: Request) -> RunDetail:
    mode = "demo" if get_settings().demo_mode else "openai"
    return _service(request).create(body, mode)


@router.get("", response_model=RunList)
async def list_runs(request: Request) -> RunList:
    return RunList(runs=_service(request).list())


@router.get("/{run_id}", response_model=RunDetail)
async def get_run(run_id: str, request: Request) -> RunDetail:
    return _service(request).get(run_id)


@router.post("/{run_id}/approve", response_model=RunDetail)
async def approve_run(run_id: str, request: Request) -> RunDetail:
    return _service(request).decide(run_id, "approved", None)


@router.post("/{run_id}/reject", response_model=RunDetail)
async def reject_run(run_id: str, body: RejectInput, request: Request) -> RunDetail:
    return _service(request).decide(run_id, "rejected", body.reason)


@router.post("/{run_id}/cancel", response_model=RunDetail)
async def cancel_run(run_id: str, request: Request) -> RunDetail:
    return _service(request).cancel(run_id)
