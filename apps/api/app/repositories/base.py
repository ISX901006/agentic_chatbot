"""Repository protocol. Each run is an aggregate (RunDetail) mutated
atomically through `update`; approval tokens are stored only as hashes and
never leave the repository layer."""

from __future__ import annotations

import hashlib
from collections.abc import Callable
from typing import Protocol

from app.domain.models import RunDetail, RunSummary

Mutation = Callable[[RunDetail], None]


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def summarise(detail: RunDetail) -> RunSummary:
    r = detail.run
    return RunSummary(
        id=r.id,
        goal=r.goal,
        status=r.status,
        created_at=r.created_at,
        provider_mode=r.provider_mode,
    )


class RunRepository(Protocol):
    kind: str

    def create(self, detail: RunDetail) -> None: ...

    def get(self, run_id: str) -> RunDetail | None: ...

    def list(self, limit: int = 50) -> list[RunSummary]: ...

    def update(self, run_id: str, mutate: Mutation) -> RunDetail: ...

    def store_approval_token(self, run_id: str, token: str) -> None: ...

    def consume_approval_token(self, run_id: str, token: str) -> bool: ...
