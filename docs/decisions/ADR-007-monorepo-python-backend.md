# ADR-007: TypeScript frontend + Python backend monorepo; reuse of the UI layer

- Status: accepted (2026-12-17)

## Context
The first build iteration was a single Next.js app with a TypeScript agent backend. Mid-build the
stack requirement changed to a Python backend (FastAPI + LangChain + LangGraph).

## Decision
- Monorepo: `apps/web` (Next.js) and `apps/api` (FastAPI), shared `knowledge/`, shared `docs/`.
- The **View and ViewModel layers were kept** (moved with `git mv` to preserve history): they
  already depended only on the typed API client and Zod contracts, so swapping the backend
  needed no component prop changes, which is exactly what MVVM is meant to allow.
- All TypeScript server code (agents, RAG, repositories, API routes) was deleted and rebuilt in
  Python. Contracts moved to `apps/web/src/lib/contracts` and now mirror the FastAPI OpenAPI
  schema; a cross-language contract test parses real backend responses.
- Python tooling: uv (lockfile, fast, reproducible), ruff, mypy strict, pytest.

## Consequences
- Two toolchains in CI (Node + Python) and two deploy targets (Vercel + Render/Railway).
- CORS and a configurable API base URL are required; the browser never sees model keys.
