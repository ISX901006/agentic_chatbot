# ADR-006: Repository protocol; in-memory by default, Postgres optional

- Status: accepted (2026-12-17)

## Decision
- `RunRepository` protocol (`app/repositories/base.py`) with an atomic `update(run_id, mutate)`
  over the `RunDetail` aggregate, plus approval-token storage (hash only, single use).
- Default `MemoryRunRepository`: zero setup, demo-safe, thread-safe (RLock, deep copies).
- If `DATABASE_URL` is set: `SqlRunRepository` (SQLAlchemy 2, pg8000 driver, BSD licence;
  chosen over psycopg for licence simplicity). Tables: `campaign_runs` (aggregate JSON +
  status/created_at columns), `audit_log` (append-only rows for accountability queries),
  `approval_tokens` (hashed). Tested against SQLite through the same code path.
- The knowledge index is not persisted: it is rebuilt at boot from `knowledge/` (ADR-001).

## Why
The MVP must not be blocked by database setup, and the aggregate is always read whole by the UI.
A document-per-run model keeps writes atomic and the schema stable while agent outputs evolve.

## Trade-offs / production path
- JSON aggregate is not ideal for analytics; normalise `run_steps`, `variants`, `approvals` when
  reporting needs appear.
- The LangGraph checkpointer is in-memory: a run awaiting approval cannot be resumed after a
  restart even with Postgres (the UI still shows it; reviewers regenerate). Production: use the
  Postgres checkpointer with the same thread ids.
- No migrations tool yet (tables are created on boot); add Alembic before schema changes.
