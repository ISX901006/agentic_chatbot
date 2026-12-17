# PRD: Campaign Agent Studio

## Problem
Marketers need channel-ready campaign drafts quickly, but generative AI copy can invent specs,
overclaim, stereotype audiences or break channel rules, and nobody can see why. Teams need
speed **with** grounded facts, visible reasoning and a human in control.

## Users
- **Marketer** (primary): writes a brief, reviews drafts, approves or rejects.
- **Reviewer / brand-legal** (secondary): audits claims, citations and decisions.
- **Assessor**: must be able to run it with no login and no API key.

## Goals / success criteria
1. From a one-paragraph brief, produce one variant per selected channel (email, Instagram, push)
   in under ~15 s in Demo Mode.
2. 100% of numeric claims carry a citation to a retrieved chunk and match `facts.json`.
3. Known-bad claims (wrong battery figure, superlatives, medical, competitor, water, dark
   patterns, exclusionary language) are blocked before a human sees an approvable variant.
4. Nothing is published without an explicit human approval; every decision is audited.
5. Every step, tool call and score is visible; Demo Mode and AI-generated content are disclosed.

## Scope (MVP)
- Chat UI with run history, controls, example briefs, live agent step cards, channel previews,
  approve/reject/regenerate/stop, audit log, estimate with assumptions.
- Agents: Planner, Researcher, Copywriter, Brand Guardian, Analyst; LangGraph orchestration with
  revision loop and approval interrupt; simulated publish.
- RAG over self-authored knowledge docs; hybrid retrieval when embeddings exist.
- Demo Mode (no key) and OpenAI mode; in-memory or Postgres persistence.

## Out of scope
Real publishing, authentication/SSO, multi-tenant workspaces, image generation, localisation,
Singapore pricing (unverified), analytics on real campaign data.

## Non-functional
WCAG 2.2 AA; no personal data collected; secrets only in env; rate limit on run creation; brief
≤ 1200 chars; functions ≤ 70 lines; CI on both apps; small/cheap model by default.
