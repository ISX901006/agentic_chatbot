# Architecture

## 1. Pattern: MVVM frontend + layered backend

The **frontend uses MVVM**:
- **View** (`apps/web/src/components/studio/*`): React components that render props and forward
  user intents. They cannot fetch or import the API client (ESLint-enforced).
- **ViewModel** (`apps/web/src/features/campaign-chat/useCampaignChatViewModel.ts`): composes
  `useRunQueries` (read side: TanStack Query polling) and `useRunCommands` (write side:
  mutations + AbortController), plus pure state modules (`composer-state.ts` reducer,
  `stream.ts` mapping `RunDetail → StreamItem[]`). Exposes state + commands; no business rules.
- **Model**: the server's `RunDetail` aggregate, fetched through the typed client
  `apps/web/src/lib/api-client.ts` and validated with Zod contracts (`lib/contracts/*`), which
  mirror the FastAPI OpenAPI schema. The API client is injected via React context
  (`features/api-context.tsx`) so tests swap in a fixture client.

The **backend is layered** (dependencies point down only):

```mermaid
flowchart TB
  subgraph View["View (React)"]
    Shell[StudioShell] --> Stream[MessageStream] --> Cards["AgentStepCard / VariantCard / ApprovalPanel / RunSummary"]
    Shell --> Composer
  end
  subgraph VM["ViewModel (hooks)"]
    CVM[useCampaignChatViewModel] --> Q[useRunQueries<br/>poll 1s while active]
    CVM --> Cmd[useRunCommands<br/>create / approve / reject / cancel / edit]
  end
  Client["api-client.ts + Zod contracts"]
  View -- props / commands --> VM
  VM --> Client
  Client -- HTTP --> Routers
  subgraph Backend["apps/api"]
    Routers["routers/ (Pydantic validation, PII guard, rate limit)"] --> Service["services/run_service.py"]
    Service --> Graph["agents/graph.py (LangGraph StateGraph)"]
    Graph --> Agents["planner · researcher · copywriter · guardian · analyst · approval"]
    Agents --> Tools["tools/registry.py (read | write+token)"]
    Agents --> Provider["providers/ (OpenAI | Mock)"]
    Agents --> Domain["domain/ (models, compliance, estimate)"]
    Tools --> RAG["rag/ (chunker, BM25 + vectors, RRF)"]
    Service & Agents & Tools --> Repo["repositories/ (memory | SQLAlchemy)"]
  end
```

## 2. The agent workflow (LangGraph)

```mermaid
stateDiagram-v2
  [*] --> plan
  plan --> research
  research --> draft
  draft --> guard
  guard --> draft: hard failure and revisions < 2 (only failing channels)
  guard --> estimate: all pass, or escalate after 2 revisions
  estimate --> approval
  approval --> publish: human approved (token)
  approval --> draft: refine (reviewer instruction)
  approval --> [*]: rejected / cancelled
  publish --> [*]
```

- Routing is deterministic Python (`route_after_guard`, `route_after_approval`); no LLM picks
  the next step.
- `approval` calls LangGraph `interrupt()`. The graph is checkpointed (`InMemorySaver`,
  thread id = run id) and resumed by `RunService.approve/reject` with `Command(resume=...)`.
- Each node is wrapped by `recorded_step` (`agents/recorder.py`), which stores a `RunStep` with
  agent, attempt, status, input/output JSON, duration, error, tool calls and validation layers.
  Stop sets the run to `cancelled`; the next step boundary raises `RunCancelledError`.
- Graph state carries routing data only (attempt, pending channels, feedback, verdict); the
  run aggregate lives in the repository, which is what the UI polls.

## 3. Five validation layers

| Layer | Where | Fails how |
|---|---|---|
| 1 Schema | `agents/structured.py` | Pydantic parse of structured output; one repair retry with the error; then Planner falls back to a template plan, Copywriter fails the step (no fake copy) |
| 2 Grounding | `domain/compliance/grounding.py` | citation IDs must be in this run's evidence; every number in the copy must be in a cited claim whose cited chunk contains it |
| 3 Facts and policy | `facts_check.py`, `banned.py`, `channel_rules.py` | model-aware battery/price/spec check vs `facts.json`; banned claims; channel limits |
| 4 Judge | `agents/guardian.py` + `guardian_rules.judge_layer` | one rubric call for clean drafts; skipped on hard failure; below 3.5 = soft warning |
| 5 Human | `agents/approval.py` | `pending` while the gate is open; approve/reject with reason, or refine with an instruction; recorded with actor and time |
| Refinement | `agents/graph.py` (`_refine_state`), `RunService.refine` | `POST /api/runs/{id}/refine` resumes the gate with `decision=refine`: all channels go back to the Copywriter (prompt v3) with the brief, current copy incl. reviewer edits, Guardian findings and the instruction, under a fresh 2-revision budget; every layer re-runs and a new gate opens. Audited as `run.refine_requested` and `copy.revised`; publishing still needs a new approval |
| Reviewer edit | `domain/edits.py`, `RunService.edit_variant` | `PUT /api/runs/{id}/variants/{variantId}` stores the edit as a new version, re-runs layers 2-3 on it (judge not re-run), resets layer 5 to pending, audits `variant.edited`; approval is refused server-side while any latest version fails a hard check |

Hard failures loop back to the Copywriter (max 2 revisions); then the run is **escalated**:
visible to the reviewer, reject or regenerate only.

## 4. Traced example: one brief, end to end

1. **View**: the user clicks the *CNY on the MRT* chip, then **Send brief** in `Composer.tsx`,
   whose form `onSubmit` is wired to `vm.actions.submit` in `StudioShell.tsx`.
2. **ViewModel**: `submit` in `useCampaignChatViewModel.ts` validates the composer state
   (`validateComposer`), then calls `commands.create.mutate(input)` in `useRunCommands.ts`. This
   creates an `AbortController` and calls `api.createRun(input, signal)`.
3. **API client**: `createApiClient` sends `POST /api/runs` and parses the 201 body with
   `runDetailSchema`. Error bodies map to `ApiError(code)`.
4. **Router**: `routers/runs.py::create_run`. Pydantic `CreateRunInput` trims the brief and caps it
   at 20–1200 characters. `find_pii` refuses briefs that contain personal data, and the
   `RateLimiter` allows 5 runs per minute. The request is then delegated.
5. **Service**: `RunService.create` stores a `running` run plus a `run.created` audit entry, then
   starts `graph.invoke({"run_id": …})` in a background thread and returns 201 immediately.
6. **Graph → Planner**: the `plan` node calls `run_planner`, which calls `call_structured` with
   `Plan` and `prompts/planner.py`. That goes to `provider.structured` (OpenAI
   `with_structured_output`, or the mock). Layer 1 is recorded and the plan is saved.
7. **Graph → Researcher**: `run_researcher` calls
   `registry.call("search_knowledge", …)` once for the baseline query and once per planned query.
   - The registry checks the tool's permission (`read`), invokes the LangChain `StructuredTool`, and
     records a `ToolCallRecord`.
   - The tool calls `HybridRetriever.search`: BM25 (plus vectors and `EnsembleRetriever` RRF in
     hybrid mode), returning chunk IDs with keyword, semantic and fused scores.
   - The resulting `EvidencePack` is saved, followed by a `tools.read` audit entry.
8. **Graph → Copywriter**: `run_copywriter` returns a `CopyDraft`, which becomes one `Variant` per
   channel, each with cited `claims`.
9. **Graph → Guardian**: `run_guardian` runs `check_variant` on every draft (layers 2–3).
   - The mock seeds "The best AirPods ever" into Instagram on the first attempt, so
     `unsupported_superlative` fires as a hard failure.
   - The judge runs only on the clean drafts (layer 4).
   - The verdict is `revise`, so `route_after_guard` sends the graph back to `draft` with feedback
     for Instagram only. On attempt 2 every check passes.
10. **Graph → Analyst → approval**: `estimate_campaign` produces the estimate. `approval_node`
    opens the gate: the run moves to `awaiting_approval`, a `waiting` step is added, and
    `interrupt()` suspends the graph.
11. **Back up**: `useRunQueries` has been polling `GET /api/runs/{id}` every 1 s, so every step
    appeared live.
    - `buildStreamItems` maps the `RunDetail` to stream items.
    - `MessageStream` renders `AgentStepCard`, `VariantCard`/`ChannelPreview` and `ApprovalPanel`.
    - `liveStatusText` feeds the `aria-live` region.
12. **Human decision**: **Approve** goes through `useRunCommands.approve` to
    `POST /api/runs/{id}/approve` and `RunService.approve`.
    - The service creates a random single-use token and stores only its SHA-256 hash.
    - It records the `Approval` and an audit entry, then resumes the graph with
      `Command(resume={"decision": "approved", "token": …})`.
    - `publish_node` calls `registry.call("publish_campaign", …, approval_token=token)`. The
      registry verifies and consumes the token, the simulated publish marks the variants
      `published`, and the run ends as `published`.
    - The response is the updated `RunDetail`, and the UI shows `RunSummary` with the audit
      reference.

## 5. Contracts and errors
- FastAPI generates OpenAPI from `app/domain/models.py` (camelCase aliases). The web app mirrors
  it in `src/lib/contracts/*.ts`. Contract tests run in both suites (`tests/test_openapi.py`,
  `apps/web/tests/lib/contract.test.ts`, which parses real exported responses).
- Errors: `AppError` subclasses map to `{error:{code,message}}` (`app/errors.py`). Unhandled
  exceptions return a generic `server_error` and never echo internals.

## 6. Security notes
- Secrets only via pydantic-settings `SecretStr`. Never logged, never sent to the browser.
- CORS allowlist from `CORS_ORIGINS`. Security headers on the API (nosniff, DENY, no-referrer,
  no-store) and on the web app (CSP with `connect-src` limited to the API origin,
  X-Frame-Options, Referrer-Policy, Permissions-Policy).
- Markdown is rendered with `rehype-sanitize`. Inputs are validated at every boundary. Write
  tools are approval-gated. Read-only tools are the only ones `read_only_tools()` would bind to an LLM.
