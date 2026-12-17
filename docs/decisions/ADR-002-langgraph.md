# ADR-002: LangChain + LangGraph for orchestration (vs hand-rolled, vs single agent)

- Status: accepted (2026-12-17)

## Context
The workflow has fixed stages, a bounded revision loop, a hard human gate before a write action,
step-level tracing, and must be explainable in a walkthrough. The stack brief fixes LangChain +
LangGraph for the Python backend.

## Decision
- One `StateGraph` in `app/agents/graph.py`. Nodes = agents; routing = small pure functions
  (`route_after_guard`, `route_after_approval`). The LLM never decides control flow.
- Human gate via LangGraph `interrupt()` + checkpointer (thread id = run id), resumed with
  `Command(resume=...)` by the API.
- LangChain pieces only where they add value: `ChatPromptTemplate` (versioned prompts),
  `with_structured_output` (Pydantic schemas), `StructuredTool` (typed tool args),
  `BM25Retriever`/`InMemoryVectorStore`/`EnsembleRetriever` (retrieval). No legacy chains/agents.
- Our own seams around them: `LlmProvider` protocol (OpenAI vs deterministic mock),
  `ToolRegistry` (permission gate before any tool runs), `recorded_step` (trace + audit),
  repositories (state the UI polls).

## Alternatives
- **Hand-rolled state machine**: fewer dependencies and fully transparent, but we would
  re-implement checkpoint/resume for the approval pause and lose a standard vocabulary reviewers
  recognise. Our routing functions are still plain Python, so the explainability benefit is kept.
- **Single ReAct-style agent with tools**: less code, but non-deterministic step order, harder to
  guarantee "validate before human", harder to test loop termination, and the LLM could try to
  call a write tool. Rejected for a compliance-sensitive workflow.

## Consequences
- Tests drive the real graph with the mock provider (revision termination, interrupt, resume).
- `InMemorySaver` means a suspended approval does not survive an API restart (see ADR-006);
  `langgraph-checkpoint-postgres` is the production swap.
- Library churn risk: versions are pinned in `pyproject.toml`/`uv.lock`; APIs were checked
  against the installed versions (e.g. `EnsembleRetriever` now lives in `langchain-classic`).
