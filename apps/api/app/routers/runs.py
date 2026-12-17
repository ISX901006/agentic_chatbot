"""Run controllers: parse + validate (Pydantic), apply input guardrails and
rate limiting, delegate to RunService. No business rules here."""

from __future__ import annotations

from fastapi import APIRouter, Request

from app.domain.compliance.text import copy_text
from app.domain.guardrails import find_pii
from app.domain.models import (
    CreateRunInput,
    EditVariantInput,
    RefineInput,
    RejectInput,
    RunDetail,
    RunList,
)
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


def _reject_pii(text: str, where: str) -> None:
    pii = find_pii(text)
    if pii:
        raise PiiDetectedError(
            f"Please remove personal data from the {where} ({', '.join(pii)}). "
            "This tool does not need or store personal data."
        )


@router.post("", response_model=RunDetail, status_code=201)
async def create_run(body: CreateRunInput, request: Request) -> RunDetail:
    _reject_pii(body.goal, "brief")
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


@router.post("/{run_id}/refine", response_model=RunDetail)
def refine_run(run_id: str, body: RefineInput, request: Request) -> RunDetail:
    """Follow-up instruction: the same run is redrafted and re-validated."""
    _reject_pii(body.instruction, "instruction")
    _limit(request)
    return _service(request).refine(run_id, body.instruction)


@router.put("/{run_id}/variants/{variant_id}", response_model=RunDetail)
def edit_variant(
    run_id: str, variant_id: str, body: EditVariantInput, request: Request
) -> RunDetail:
    """Reviewer edit: stored as a new version and re-validated before it can be approved."""
    _reject_pii(copy_text(body.copy_), "edited copy")
    return _service(request).edit_variant(run_id, variant_id, body.copy_)


@router.post("/{run_id}/cancel", response_model=RunDetail)
async def cancel_run(run_id: str, request: Request) -> RunDetail:
    return _service(request).cancel(run_id)
