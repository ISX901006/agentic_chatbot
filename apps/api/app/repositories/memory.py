"""In-memory repository (default; zero setup, demo-safe; data resets on restart)."""

from __future__ import annotations

import threading

from app.domain.models import RunDetail, RunSummary
from app.errors import NotFoundError
from app.repositories.base import Mutation, hash_token, summarise


class MemoryRunRepository:
    kind = "memory"

    def __init__(self) -> None:
        self._lock = threading.RLock()
        self._runs: dict[str, RunDetail] = {}
        self._tokens: dict[str, tuple[str, bool]] = {}

    def create(self, detail: RunDetail) -> None:
        with self._lock:
            self._runs[detail.run.id] = detail.model_copy(deep=True)

    def get(self, run_id: str) -> RunDetail | None:
        with self._lock:
            found = self._runs.get(run_id)
            return found.model_copy(deep=True) if found else None

    def list(self, limit: int = 50) -> list[RunSummary]:
        with self._lock:
            runs = sorted(self._runs.values(), key=lambda d: d.run.created_at, reverse=True)
            return [summarise(d) for d in runs[:limit]]

    def update(self, run_id: str, mutate: Mutation) -> RunDetail:
        with self._lock:
            current = self._runs.get(run_id)
            if current is None:
                raise NotFoundError(f"Run {run_id} not found")
            draft = current.model_copy(deep=True)
            mutate(draft)
            self._runs[run_id] = draft
            return draft.model_copy(deep=True)

    def store_approval_token(self, run_id: str, token: str) -> None:
        with self._lock:
            self._tokens[run_id] = (hash_token(token), False)

    def consume_approval_token(self, run_id: str, token: str) -> bool:
        """Single use: valid once, for this run only."""
        with self._lock:
            stored = self._tokens.get(run_id)
            if stored is None or stored[1] or stored[0] != hash_token(token):
                return False
            self._tokens[run_id] = (stored[0], True)
            return True
