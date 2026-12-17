"""SQLAlchemy repository (used when DATABASE_URL is set, e.g. Postgres/Neon
via pg8000). Each run aggregate is stored as JSON in `campaign_runs`; audit
entries are also appended to an `audit_log` table for accountability queries;
approval tokens are stored hashed in `approval_tokens`. See ADR-006."""

from __future__ import annotations

from sqlalchemy import (
    Boolean,
    Column,
    MetaData,
    String,
    Table,
    Text,
    create_engine,
    insert,
    select,
    update,
)
from sqlalchemy.engine import Connection

from app.domain.models import RunDetail, RunSummary
from app.errors import NotFoundError
from app.repositories.base import Mutation, hash_token, summarise

metadata = MetaData()
runs_table = Table(
    "campaign_runs",
    metadata,
    Column("id", String(40), primary_key=True),
    Column("created_at", String(40), nullable=False, index=True),
    Column("status", String(30), nullable=False),
    Column("detail", Text, nullable=False),
)
audit_table = Table(
    "audit_log",
    metadata,
    Column("id", String(40), primary_key=True),
    Column("run_id", String(40), nullable=False, index=True),
    Column("actor", String(80), nullable=False),
    Column("action", String(80), nullable=False),
    Column("detail", Text, nullable=False),
    Column("created_at", String(40), nullable=False),
)
tokens_table = Table(
    "approval_tokens",
    metadata,
    Column("run_id", String(40), primary_key=True),
    Column("token_hash", String(64), nullable=False),
    Column("used", Boolean, nullable=False, default=False),
)


class SqlRunRepository:
    kind = "postgres"

    def __init__(self, url: str) -> None:
        self._engine = create_engine(url, pool_pre_ping=True)
        metadata.create_all(self._engine)

    def _load(self, conn: Connection, run_id: str) -> RunDetail | None:
        row = conn.execute(select(runs_table.c.detail).where(runs_table.c.id == run_id)).first()
        return RunDetail.model_validate_json(row[0]) if row else None

    def _append_audit(self, conn: Connection, before: RunDetail | None, after: RunDetail) -> None:
        known = {a.id for a in before.audit} if before else set()
        rows = [a.model_dump() for a in after.audit if a.id not in known]
        if rows:
            conn.execute(insert(audit_table), rows)

    def create(self, detail: RunDetail) -> None:
        with self._engine.begin() as conn:
            conn.execute(
                insert(runs_table).values(
                    id=detail.run.id,
                    created_at=detail.run.created_at,
                    status=detail.run.status,
                    detail=detail.model_dump_json(by_alias=True),
                )
            )
            self._append_audit(conn, None, detail)

    def get(self, run_id: str) -> RunDetail | None:
        with self._engine.connect() as conn:
            return self._load(conn, run_id)

    def list(self, limit: int = 50) -> list[RunSummary]:
        query = select(runs_table.c.detail).order_by(runs_table.c.created_at.desc()).limit(limit)
        with self._engine.connect() as conn:
            return [summarise(RunDetail.model_validate_json(r[0])) for r in conn.execute(query)]

    def update(self, run_id: str, mutate: Mutation) -> RunDetail:
        with self._engine.begin() as conn:
            before = self._load(conn, run_id)
            if before is None:
                raise NotFoundError(f"Run {run_id} not found")
            after = before.model_copy(deep=True)
            mutate(after)
            conn.execute(
                update(runs_table)
                .where(runs_table.c.id == run_id)
                .values(status=after.run.status, detail=after.model_dump_json(by_alias=True))
            )
            self._append_audit(conn, before, after)
            return after

    def store_approval_token(self, run_id: str, token: str) -> None:
        with self._engine.begin() as conn:
            conn.execute(tokens_table.delete().where(tokens_table.c.run_id == run_id))
            conn.execute(insert(tokens_table).values(run_id=run_id, token_hash=hash_token(token)))

    def consume_approval_token(self, run_id: str, token: str) -> bool:
        with self._engine.begin() as conn:
            result = conn.execute(
                update(tokens_table)
                .where(tokens_table.c.run_id == run_id)
                .where(tokens_table.c.token_hash == hash_token(token))
                .where(tokens_table.c.used.is_(False))
                .values(used=True)
            )
            return result.rowcount == 1
