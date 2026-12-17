# ADR-004: Polling instead of SSE/WebSockets for run progress

- Status: accepted (2026-12-17)

## Decision
The client polls `GET /api/runs/{id}` every 1 s while a run is `queued`/`running`
(TanStack Query `refetchInterval`), and the run list every 5 s. Polling stops when the run
reaches a non-active status.

## Why
- Runs take seconds, not minutes; 1 s granularity matches step durations.
- Stateless HTTP works on Render/Railway free tiers, through proxies, and across instance
  restarts; no sticky sessions or connection limits.
- The aggregate (`RunDetail`) is the single source of truth: every poll is a full, Zod-validated
  snapshot, so the UI can never drift from server state, and reload/resume is trivial.
- Simpler to test (ViewModel tests use a fixture client).

## Trade-offs
- Up to ~1 s latency and some redundant payload. At scale: ETag/`If-None-Match`, or SSE for step
  events with the same `RunDetail` snapshot endpoint as fallback.
