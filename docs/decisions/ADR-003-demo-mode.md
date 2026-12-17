# ADR-003: Deterministic mock provider and Demo Mode

- Status: accepted (2026-12-17)

## Context
Reviewers must be able to use the deployed app with no login and no API key; tests must be
deterministic; screen recordings must be repeatable.

## Decision
- `OPENAI_API_KEY` blank **or** `OPENAI_MODEL` unset ⇒ Demo Mode (`Settings.demo_mode`).
- `MockProvider` implements the same `LlmProvider.structured(schema, prompt, variables, context)`
  contract: it renders the same prompt template (so variable contracts are exercised) and builds
  schema instances from the run's own evidence (`providers/mock_builders.py`). It is honest:
  copy is templated, every number is cited, and the judge is labelled "Demo heuristic (no LLM)".
- Attempt 1 deliberately seeds one superlative so the Guardian revision loop is visible.
- Retrieval in Demo Mode is BM25-only and the evidence pack says so (`fallbackReason`).
- The UI shows a **Demo Mode** badge (from `/api/info`) and a footer disclosure.
- Simulated latency (`DEMO_LATENCY_MS`, default 700 ms per call) so progress is observable; 0 in
  tests. The mock can inject schema failures to test repair and fallback paths.

## Consequences
- Demo Mode output is not creative; it demonstrates the workflow, validation and UX honestly.
- The same validation layers apply in both modes, so OpenAI output gets identical scrutiny.
