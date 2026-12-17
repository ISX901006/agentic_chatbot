"""Run controllers: parse + validate (Pydantic), apply input guardrails and
rate limiting, delegate to RunService. No business rules here."""

from __future__ import annotations

from fastapi import APIRouter, Request

from app.domain.guardrails import find_pii
from app.domain.models import CreateRunInput, RejectInput, RunDetail, RunList
from app.errors import AppError, RateLimitedError
from app.rate_limit import RateLimiter
from app.services.run_service import RunService

router = APIRouter(prefix="/api/runs", tags=["runs"])


class PiiDetectedError(AppError):
    status_code = 422
    code = "pii_detected"


def _service(request: Request) -> RunService:
    service: RunService = request.app.state.run_service
    return service


def _limit(request: Request) -> None:
    limiter: RateLimiter = request.app.state.rate_limiter
    client = request.client.host if request.client else "unknown"
    if not limiter.allow(client):
        raise RateLimitedError("Too many campaign runs. Please wait a minute and try again.")


@router.post("", response_model=RunDetail, status_code=201)
async def create_run(body: CreateRunInput, request: Request) -> RunDetail:
    pii = find_pii(body.goal)
    if pii:
        raise PiiDetectedError(
            f"Please remove personal data from the brief ({', '.join(pii)}). "
            "This tool does not need or store personal data."
        )
    _limit(request)
    return _service(request).create(body)


@router.get("", response_model=RunList)
async def list_runs(request: Request) -> RunList:
    return RunList(runs=_service(request).list())


@router.get("/{run_id}", response_model=RunDetail)
async def get_run(run_id: str, request: Request) -> RunDetail:
    return _service(request).get(run_id)


@router.post("/{run_id}/approve", response_model=RunDetail)
def approve_run(run_id: str, request: Request) -> RunDetail:
    return _service(request).approve(run_id)


@router.post("/{run_id}/reject", response_model=RunDetail)
def reject_run(run_id: str, body: RejectInput, request: Request) -> RunDetail:
    return _service(request).reject(run_id, body.reason)


@router.post("/{run_id}/cancel", response_model=RunDetail)
async def cancel_run(run_id: str, request: Request) -> RunDetail:
    return _service(request).cancel(run_id)
