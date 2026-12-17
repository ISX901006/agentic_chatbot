# Campaign Agent Studio

> **Live app:** https://campaign-agent-studio-lemon.vercel.app · **API:** https://agentic-chatbot-zfct.onrender.com/health
> **Source:** https://github.com/ISX901006/agentic_chatbot · **Owner:** Isaac (GitHub: ISX901006)
> No login needed. Production runs with an OpenAI model; without an API key the same app runs in
> Demo Mode. The API is on Render's free tier: the first request after idle can take about 30 s,
> so open `/health` first.

A chat-first, multi-agent marketing studio. A marketer states a campaign goal, for example:

> Promote AirPods 5 to young professionals commuting on the MRT in Singapore for Chinese New Year.
> Email, Instagram and push. Playful but premium.

A LangGraph workflow then **plans** the work, **retrieves** grounded product facts from a RAG
knowledge base (hybrid BM25 + embeddings), **drafts** channel-specific copy in which every factual
claim cites a retrieved chunk, **validates** the output in five layers, **revises** failing channels
(max 2 loops), and **stops at a human approval gate** before a simulated publish. Every step, tool
call, score and decision is visible in the UI and written to an audit log.

*Unofficial concept prototype for assessment purposes. Not affiliated with or endorsed by Apple.*
No Apple marketing copy, logos or photography are used; illustrations are CSS/SVG.

---

## Assessment criteria → evidence (verify each in under a minute)

| Area | Where to look | What it shows |
|---|---|---|
| **UI Components** | [`apps/web/src/components/studio/`](apps/web/src/components/studio), [`components/ui/`](apps/web/src/components/ui), [UI section below](#ui-components) | 16 domain components (step cards, channel previews, approval panel, citations, validation layers); shadcn/ui primitives adapted, not pasted; designed empty / loading / error states; component tests in `apps/web/tests/components/` |
| **Application Architecture** | [`docs/architecture.md`](docs/architecture.md), [`apps/api/app/agents/graph.py`](apps/api/app/agents/graph.py) | MVVM on the frontend (View → ViewModel hook → typed API client); layered backend (router → service → LangGraph → agents → tools/RAG/providers → repositories); Mermaid diagrams and one fully traced request |
| **Project Structure** | [Folder tree](#project-structure) · [`apps/web/eslint.config.mjs`](apps/web/eslint.config.mjs) | One responsibility per folder; boundaries **enforced in code** (ESLint `no-restricted-imports` / `no-restricted-globals`: Views cannot `fetch` or import the API client; contracts cannot import React) |
| **Code Quality** | [`.github/workflows/ci.yml`](.github/workflows/ci.yml), [`apps/api/scripts/check_function_length.py`](apps/api/scripts/check_function_length.py) | 70-line function limit enforced in CI on both sides (ESLint `max-lines-per-function`, Python AST script); TS strict + no `any`; mypy `--strict`; ruff; typed errors with one `{error:{code,message}}` shape |
| **Unit Testing** | [`apps/api/tests/`](apps/api/tests), [`apps/web/tests/`](apps/web/tests), [Testing section](#testing) | 142 pytest + 83 Vitest tests: claim checker ("30 hours battery" fails), grounding, channel rules, output length (incl. the push cap case), reviewer edits re-validated before approval, refinement, permission gate, revision-loop termination, approval interrupt, schema repair/fallback, retrieval ranking/fusion, analyst maths, ViewModel transitions, cross-language contract |
| **AI-Assisted Development** | [`AGENTS.md`](AGENTS.md), [`docs/AI_WORKFLOW.md`](docs/AI_WORKFLOW.md), [`docs/decisions/`](docs/decisions), git history | Maintained project context for AI tools, phase-by-phase instructions, review checklist, validation evidence; one commit per phase |

Responsible AI mapping (Accenture principles → feature → test/doc): [`docs/RESPONSIBLE_AI.md`](docs/RESPONSIBLE_AI.md).

---

## Demo script (60-90 seconds, no setup needed)

Open the deployed app (or run locally). Demo Mode needs no key; the mock provider is deterministic,
so the recording is repeatable.

| Time | Do | Say / point at |
|---|---|---|
| 0:00 | Show the empty state, header **Demo Mode** badge and footer disclaimer | "AI drafts, a human decides. No personal data is collected." |
| 0:08 | Click the **CNY on the MRT** example chip, show Email / Instagram / Push, audience and tone controls; **Send brief** | "Brief length is capped and checked for personal data." |
| 0:15 | Watch step cards: **Planning → Searching knowledge → Drafting copy → Checking claims** (spinners, durations) | "This is a LangGraph state machine, not an LLM choosing the route." |
| 0:25 | Expand **Searching knowledge**: read-only tool calls, then **retrieved sources** with keyword / semantic scores | "Hybrid retrieval; in Demo Mode it is BM25-only and says so." |
| 0:35 | First **Checking claims** card shows L3 **fail**: Instagram used "The best AirPods ever" | "Deterministic checks catch an unsupported superlative; the judge is skipped, it can never override a hard failure." |
| 0:45 | Second **Drafting copy (attempt 2)** fixes only Instagram; checks pass | "Revision loop, max 2, then escalate to a human." |
| 0:52 | Scroll the variant cards: email / Instagram / push mockups, compliance badge, judge scores, cited claims with chunk IDs, five validation layers | "Every number is cited and matched against the fact table." |
| 1:05 | Show the estimate line and its assumptions | "Deterministic estimate, labelled as assumptions, not a forecast." |
| 1:10 | **Approve and publish (simulated)** → summary with audit reference; open **Audit log** | "A single-use approval token is verified server-side before the write tool runs." |
| 1:20 | Optional: start another brief and press **Stop**; or **Reject** with a reason | "Stop cancels the server run; rejections need a reason and are audited." |

---

## Run locally

Prerequisites: Node 20.9+ (22 recommended), Python 3.12, [uv](https://docs.astral.sh/uv/).

```bash
git clone https://github.com/ISX901006/agentic_chatbot && cd agentic_chatbot
```

**Backend** (terminal 1):

```bash
cd apps/api
cp .env.example .env          # optional: add OPENAI_API_KEY and OPENAI_MODEL here (Demo Mode works without them)
uv sync
uv run uvicorn app.main:app --reload --port 8000
```

**Frontend** (terminal 2):

```bash
cd apps/web
cp .env.example .env.local    # NEXT_PUBLIC_API_BASE_URL=http://localhost:8000
npm install
npm run dev                   # http://localhost:3000
```

Optional, with a key: precompute embeddings to enable hybrid retrieval
(`cd apps/api && uv run python -m app.rag.ingest`). Without a key it skips cleanly.
Optional: `docker compose up` runs both apps.

### Environment variables

| File | Variable | Purpose |
|---|---|---|
| `apps/api/.env` | `OPENAI_API_KEY` | Blank = **Demo Mode** (deterministic mock provider, BM25-only retrieval) |
| | `OPENAI_MODEL` | A current small/cheap chat model your key can use (blank = Demo Mode) |
| | `OPENAI_EMBEDDING_MODEL` | Default `text-embedding-3-small` |
| | `DATABASE_URL` | Optional Postgres (e.g. Neon). Blank = in-memory repository |
| | `CORS_ORIGINS` | Comma-separated allowed frontend origins |
| `apps/web/.env.local` | `NEXT_PUBLIC_API_BASE_URL` | URL of the FastAPI backend |

Only `.env.example` files are committed (blank values). Keys live only in the API's environment;
the browser never sees them.

### Testing

```bash
cd apps/api && uv run pytest -q && uv run ruff check app tests scripts && uv run mypy && uv run python scripts/check_function_length.py
```

```bash
cd apps/web && npm run lint && npm run typecheck && npm test && npm run build
```

What the tests prove:

- **Claims are checked against facts.** "30 hours battery" fails. "Up to 5 hours … Wireless Charging Case" passes. The USB-C model's figure attached to the wrong model fails. Wrong prices, SGD prices, IP rating, chip, weight, Bluetooth version and percentages all fail.
- **Grounding holds.** Citations must belong to this run's evidence. Every number must be backed by a cited chunk that contains it.
- **Policy rules fire.** These cover banned claims, inclusive language and the channel rules: push ≤ 90 characters, email subject ≤ 60, an Instagram hook, and a CTA. The Length selector (50–400 words, default 150) sets a word target for the email body and Instagram caption, checked at ±30% and capped by the channel maximum; push keeps its 90-character limit instead.
- **The judge never overrides a hard failure.**
- **The graph behaves as specified.**
  - The revision loop stops after 2 revisions and escalates.
  - Nothing publishes before the human approval interrupt.
  - Approve resumes the graph and publishes.
  - Reject records the reason.
  - A reviewer edit is a new version that re-runs layers 2-3; an edit that adds a violation ("30 hours battery") blocks approval server-side until it is fixed.
  - Refine resumes the same run with an instruction: every channel is redrafted and re-validated, and a new approval is required.
  - Stop mid-step halts the graph.
- **The tool gate holds.** Publish without a token, with a forged token, with a reused token or with another run's token is refused.
- **Schema layer works.** The repair retry recovers from one bad output. A failed repair falls back to a template plan, while the Copywriter fails visibly with no fake copy.
- **Retrieval behaves.** The chunker produces stable IDs, BM25 ranks correctly, the category filter applies, RRF ordering holds, and embedding failure falls back to BM25-only with a visible reason.
- **Analyst maths is correct.**
- **The API is hardened.** Error shape, CORS allowlist, PII refusal, brief cap and rate limit are all tested.
- **The frontend behaves.** ViewModel state transitions, API client error mapping, ChannelPreview, ApprovalPanel (a reason is required) and AgentStepCard states are tested.
- **Contracts match across languages.** Real FastAPI responses (`apps/web/tests/fixtures`, regenerated by `uv run python -m scripts.export_contract_sample`) are parsed by the web Zod schemas.

---

## Deployment

Two services, both auto-deployed on every push to `main`:

| Service | URL | Platform | Settings |
|---|---|---|---|
| Web (Next.js, `apps/web`) | https://campaign-agent-studio-lemon.vercel.app | Vercel | Root Directory `apps/web` |
| API (FastAPI, `apps/api`) | https://agentic-chatbot-zfct.onrender.com | Render, Python web service | Root Directory `apps/api`, uv-managed |

**Why two services.** The OpenAI key must never reach the browser. The frontend is static UI plus
a typed API client; every model call, retrieval, validation rule and the approval gate run in the
Python API, which is the only place secrets exist. It also keeps the LangChain/LangGraph stack in
Python without a Node runtime on the server path.

**Environment variables (names only; values live in each platform's dashboard, never in git).**

| Service | Variable | Value / purpose |
|---|---|---|
| Vercel | `NEXT_PUBLIC_API_BASE_URL` | `https://agentic-chatbot-zfct.onrender.com`. The only frontend variable; it is public by design and holds no secret |
| Render | `OPENAI_API_KEY` | Secret, set in Render only. Blank = Demo Mode |
| Render | `OPENAI_MODEL` | `gpt-6.1-terra` |
| Render | `CORS_ORIGINS` | `https://campaign-agent-studio-lemon.vercel.app` (the Vercel origin) |
| Render | `DATABASE_URL` | Optional Postgres. Blank = in-memory repository |
| Render | `PYTHON_VERSION` | `3.12.3` |

**Service wiring.** The browser calls the API at `NEXT_PUBLIC_API_BASE_URL`; the API only accepts
cross-origin requests from `CORS_ORIGINS`. The CSP `connect-src` in `next.config.ts` is derived
from the same URL, so a wrong value fails loudly in the browser console instead of silently.

**Render commands** (also in [`render.yaml`](render.yaml), usable as a Blueprint):

- Build: `pip install uv && uv sync --frozen --no-dev`
- Start: `uv run --no-dev uvicorn app.main:app --host 0.0.0.0 --port $PORT`
- Health check path: `/health`, which returns `{"status":"ok","providerMode":"openai"}` in production
  (`"demo"` when no key or model is set).

**Free-tier cold starts.** Render's free instances sleep when idle. The first request afterwards
takes about 30 s while the instance wakes; the UI shows a "may be waking up" error with a retry.
Warm it up by opening `/health` before a demo or review.

**Demo Mode fallback.** If `OPENAI_API_KEY` or `OPENAI_MODEL` is blank, the API switches to the
deterministic mock provider and BM25-only retrieval, and the UI shows a Demo Mode badge. The full
workflow (Guardian, approval gate, audit log) still works, so a reviewer never needs a key.

---

## Architecture

```mermaid
flowchart LR
  subgraph Web["apps/web (Next.js, MVVM)"]
    V["View<br/>components/studio/*"] --> VM["ViewModel hooks<br/>features/campaign-chat/*"]
    VM --> C["Typed API client + Zod<br/>lib/api-client.ts"]
  end
  C -- "HTTP JSON (poll 1s)" --> R
  subgraph API["apps/api (FastAPI)"]
    R["Routers<br/>validate + guardrails"] --> S["RunService"]
    S --> G["LangGraph StateGraph<br/>agents/graph.py"]
    G --> A["Agents: Planner, Researcher,<br/>Copywriter, Guardian, Analyst"]
    A --> T["Tool registry<br/>read / approval-gated write"]
    A --> P["LlmProvider<br/>OpenAI | Mock"]
    T --> K["Hybrid retriever<br/>BM25 + vectors + RRF"]
    A --> D["Compliance rules<br/>domain/compliance"]
    S & A & T --> Repo["Repository<br/>memory | SQLAlchemy"]
  end
  K --> KB[("knowledge/*.md<br/>facts.json")]
```

Workflow: `plan → research → draft → guard ⟲ (≤2 revisions) → estimate → approval (interrupt) → publish`.
Full detail, the MVVM diagram and a traced request: [`docs/architecture.md`](docs/architecture.md).

## Project structure

```text
.
├── AGENTS.md                  # Project context and rules for AI coding tools (maintained)
├── apps/
│   ├── web/                   # Next.js frontend (MVVM)
│   │   ├── src/app/           # Routes, layout, providers (no business logic)
│   │   ├── src/components/ui/ # shadcn/ui-style primitives (Radix + Tailwind)
│   │   ├── src/components/studio/ # Domain components (Views); cannot fetch
│   │   ├── src/features/      # ViewModel hooks + pure state (composer, stream)
│   │   ├── src/lib/           # Typed API client + Zod contracts mirroring OpenAPI
│   │   └── tests/             # Vitest: ViewModel, components, API client, contract
│   └── api/                   # FastAPI backend (Python 3.12, uv)
│       ├── app/routers/       # Controllers: parse, validate, guardrails, delegate
│       ├── app/services/      # RunService (drives graph) + composition root
│       ├── app/agents/        # LangGraph graph + agent nodes + step recorder
│       ├── app/prompts/       # Versioned ChatPromptTemplates
│       ├── app/tools/         # Tool registry (permission gate) + StructuredTools
│       ├── app/rag/           # Chunker, tokenizer, hybrid retriever, ingest
│       ├── app/providers/     # LlmProvider protocol: OpenAI + deterministic mock
│       ├── app/domain/        # Pydantic models, compliance rules, estimate, guardrails
│       ├── app/repositories/  # Repository protocol: memory + SQLAlchemy/Postgres
│       ├── scripts/           # Function-length check, contract sample export
│       └── tests/             # pytest
├── knowledge/                 # PRODUCT context for the agents (RAG docs + facts.json)
├── docs/                      # DEVELOPER context: PRD, architecture, ADRs, AI workflow, RAI
├── render.yaml                # API deploy blueprint
└── .github/workflows/ci.yml   # CI for both apps
```

`knowledge/` is what the **agents** read at runtime: product facts, personas and policies. `docs/`
is what **humans and AI coding tools** read to build and maintain the app. They are kept separate
on purpose, so that development notes never leak into retrieval and product data never steers
the coding assistant.

## UI components

The look is white, dark grey and one indigo accent, with light borders and minimal shadows. It
follows a chat-first layout: a collapsible sidebar (a drawer on mobile), a message stream and a
composer.

| Component | Why it exists |
|---|---|
| `StudioShell` | View root. It binds `useCampaignChatViewModel` to the layout and owns auto-scroll and the `aria-live` status region. |
| `ConversationList` | One conversation per run, each with a status badge (text and icon, never colour alone). |
| `Composer` | Brief textarea with a character counter, channel / audience / tone / length controls, example chips, and Send, which becomes Stop while running. |
| `ChannelSelect` | Compact "Channels · N" multi-select: a disclosure button over native checkboxes (keyboard and screen-reader friendly, no extra dependency); the last channel cannot be unchecked. |
| `MessageStream` | Turns a `RunDetail` into chat items: brief, steps, variants, approval, summary. The item logic lives in the pure `stream.ts`. |
| `AgentStepCard` | Tool-status card with spinner, check, failed and skipped states, duration, tool calls, validation layers and a raw trace. |
| `CitationList` | Expandable sources showing chunk title, excerpt, and keyword, semantic and fused scores. |
| `VariantCard` + `ChannelPreview` | Copy rendered inside email, Instagram or push mockups (2px near-black frame), with compliance badge, judge scores, cited claims and violations, and an "Edited by reviewer" badge on edited versions. |
| `VariantEditor` | Inline Edit at the approval gate: textarea (plus subject line for email), Save and Cancel. Saving re-runs the deterministic checks on the server. |
| `ValidationLayers` | The five layers, each with its status and reasons. |
| `ApprovalPanel` + `RefineForm` | Approve, Reject (reason required, minimum 5 characters), Regenerate, and Refine with a follow-up instruction. Approve is disabled while any latest version fails a hard check. |
| `RunSummary` | The outcome, audit reference and the estimate line with its assumptions. |
| `AuditLog` | Actor, action, detail and time for every event. |
| `Markdown` | `react-markdown` with `rehype-sanitize`, so agent text cannot inject HTML. |
| `EmptyState`, `LoadingState`, `ErrorState` | Designed states. Errors map API codes such as `rate_limited` and `network` (with a cold-start hint) to helpful text. |

**Why shadcn/ui.** It is source you own, not a dependency. The primitives are Radix: accessible
focus management, `Dialog` for the mobile sheet, and `Collapsible` for traces and citations.

How they were adapted rather than pasted:
- `Button` and `Badge` use `cva` variants trimmed to this palette.
- `NativeSelect` uses the platform `<select>` for robust keyboard and mobile behaviour, instead of a custom listbox.
- `Sheet` is reduced to the left-drawer case.
- Every control has a label, and focus rings are visible. Accessibility target: WCAG 2.2 AA.

## Key decisions (ADRs)

- [ADR-001](docs/decisions/ADR-001-retrieval.md): hybrid retrieval (BM25 + embeddings, RRF) with an in-memory index
- [ADR-002](docs/decisions/ADR-002-langgraph.md): LangChain + LangGraph rather than a hand-rolled orchestrator or a single agent
- [ADR-003](docs/decisions/ADR-003-demo-mode.md): mock provider and Demo Mode
- [ADR-004](docs/decisions/ADR-004-polling.md): polling rather than SSE
- [ADR-005](docs/decisions/ADR-005-knowledge-verification.md): knowledge verification when live sources were unreachable
- [ADR-006](docs/decisions/ADR-006-persistence.md): repository protocol, in-memory by default, Postgres optional
- [ADR-007](docs/decisions/ADR-007-monorepo-python-backend.md): TypeScript frontend + Python backend monorepo; reuse of the UI layer
- [ADR-008](docs/decisions/ADR-008-output-length-target.md): output length target and the Guardian length rule

## Known limitations

- **No authentication.** Actors are recorded as `demo-marketer` and `demo-reviewer`, both unauthenticated.
- **Pending approvals don't survive an API restart.** The LangGraph checkpointer is in memory. With `DATABASE_URL` set, run data persists, but a run that was awaiting approval cannot be resumed after a restart; regenerate it instead (ADR-006).
- **Demo Mode copy is templated.** It is deterministic, and it seeds one superlative on the first attempt so the revision loop is visible. The judge in Demo Mode is a labelled heuristic, not a model.
- **Live re-verification against Apple pages was not possible from the build sandbox.** Product facts come only from the brief's verified data (ADR-005). There is no Singapore pricing.
- **Rate limiting is per process.** Multiple instances would need Redis.
- **The OpenAI path is verified on the deployed app, not in CI.** CI and the build sandbox run in Demo Mode with no key; the owner tested the production OpenAI mode on the live deployment.
- **Runs are lost on an API restart without `DATABASE_URL`.** The default repository is in memory, so a Render restart or redeploy clears the conversation list.

## Production path

- **Identity:** SSO via OIDC with roles for marketer and approver, plus four-eyes approval.
- **Persistence:** Postgres for runs, a Postgres LangGraph checkpointer for durable interrupts, and pgvector behind the `Retriever` protocol.
- **Publishing:** real integrations (ESP, Meta Graph API, push provider) as additional write tools behind the same approval-token gate.
- **Observability:** OpenTelemetry and LangSmith traces, cost and token dashboards, alerting on Guardian failure rates.
- **Evaluation:** a golden-brief regression suite for prompts (prompt versions are already recorded per step).
- **Content:** a legal and brand review workflow for `knowledge/`, with scheduled re-verification of `facts.json`.

## AI-assisted development

AI tools were used openly, as the assessment allows. Full detail is in
[`docs/AI_WORKFLOW.md`](docs/AI_WORKFLOW.md).

- **Isaac (owner, human)** made the product decisions and did the validation: the AirPods 5
  agentic campaign theme, the Python/FastAPI + Next.js + LangChain/LangGraph stack, the three
  channels and the word-count options. He created the repo and the deployment accounts, entered
  the API keys himself, tested every deployed build and reported issues (refresh persistence,
  scroll chaining, the Guardian false positive on the disclaimer).
- **Muse (Meta AI assistant)** was the design and review partner: co-designed the agent workflow,
  MVVM architecture, hybrid RAG and five-layer validation; wrote the phased build prompts and PR
  instructions; guided the Vercel and Render setup; checked the live API and frontend; diagnosed
  production errors from screenshots and logs; reviewed generated copy, citations and compliance
  output; prepared the demo script and submission materials.
- **Claude Code** implemented the code from those prompts in phased commits and PRs, including
  tests and fixes.
- **Validation loop.** Every AI-generated change was checked by Isaac on the deployed app, by CI
  (frontend tests, lint, typecheck, build; backend pytest, ruff, mypy, function-length check) and
  by live API checks before merging. Isaac can explain and defend the architecture and decisions.

Copy generated inside the app is AI-generated or templated, and the UI labels it as such.
