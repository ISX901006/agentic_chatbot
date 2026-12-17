import type { RunDetail, RunStep, Variant } from "@/lib/contracts/run";

/**
 * UI fixture in the exact RunDetail shape returned by GET /api/runs/:id.
 * Used to build the UI before the backend existed (phase 1) and by component
 * tests. Copy and figures follow knowledge/facts.json.
 */
const RUN_ID = "run_fixture";
const t0 = Date.parse("2026-12-16T09:00:00.000Z");
const at = (ms: number) => new Date(t0 + ms).toISOString();

function step(partial: Partial<RunStep> & Pick<RunStep, "name" | "agent">, i: number): RunStep {
  return {
    id: `step_${i}`,
    runId: RUN_ID,
    attempt: 1,
    status: "succeeded",
    startedAt: at(i * 900),
    finishedAt: at(i * 900 + 800),
    durationMs: 800,
    input: {},
    output: {},
    error: null,
    toolCalls: [],
    validation: [],
    ...partial,
  };
}

const citation = {
  chunkId: "airpods5-specs#battery",
  docId: "airpods5-specs",
  title: "AirPods 5 technical specifications — Battery",
  category: "product",
  excerpt:
    "With ANC on: up to 4 hours listening (USB-C model), up to 5 hours (Wireless Charging Case model)...",
  sourceUrl: "https://support.apple.com/en-us/148760",
  keywordScore: 4.21,
  semanticScore: 0.83,
  fusedScore: 0.0328,
};

const pushVariant: Variant = {
  id: "var_push",
  runId: RUN_ID,
  channel: "push",
  revision: 2,
  copy: {
    channel: "push",
    title: "Your MRT soundtrack, upgraded",
    body: "AirPods 5 with ANC: up to 5 hrs listening (Wireless Charging Case model).",
    cta: "Explore AirPods 5",
  },
  claims: [
    { text: "up to 5 hrs listening (Wireless Charging Case model)", citations: [citation.chunkId] },
  ],
  complianceScore: 100,
  status: "passed",
  violations: [],
  judge: { brandVoice: 4, audienceFit: 5, clarity: 5, reasons: ["Concise and commute-specific."] },
  validation: [
    { layer: 1, name: "Schema", status: "pass", details: ["Matches push schema"] },
    { layer: 2, name: "Grounding", status: "pass", details: ["1/1 numeric claims cited"] },
    {
      layer: 3,
      name: "Facts & policy",
      status: "pass",
      details: ["5 hours matches wireless model"],
    },
    { layer: 4, name: "Judge rubric", status: "pass", details: ["Average 4.67 >= 3.5"] },
    { layer: 5, name: "Human approval", status: "skipped", details: ["Pending reviewer"] },
  ],
};

export const fixtureRunDetail: RunDetail = {
  run: {
    id: RUN_ID,
    goal: "Promote AirPods 5 to young professionals commuting on the MRT in Singapore for Chinese New Year. Email, Instagram and push. Playful but premium.",
    controls: {
      channels: ["push"],
      audience: "mrt-commuter",
      tone: "playful-premium",
      wordTarget: 150,
    },
    status: "awaiting_approval",
    providerMode: "demo",
    revisionCount: 1,
    createdAt: at(0),
    updatedAt: at(6000),
    error: null,
  },
  steps: [
    step({ name: "plan", agent: "Planner" }, 0),
    step(
      {
        name: "research",
        agent: "Researcher",
        toolCalls: [
          {
            tool: "searchKnowledge",
            permission: "read",
            input: { query: "battery life" },
            outputSummary: "5 chunks",
            durationMs: 4,
          },
          {
            tool: "getFactTable",
            permission: "read",
            input: {},
            outputSummary: "facts v1",
            durationMs: 1,
          },
        ],
      },
      1,
    ),
    step({ name: "draft", agent: "Copywriter" }, 2),
    step(
      { name: "guard", agent: "Brand Guardian", status: "failed", error: "1 hard violation" },
      3,
    ),
    step({ name: "draft", agent: "Copywriter", attempt: 2 }, 4),
    step({ name: "guard", agent: "Brand Guardian", attempt: 2 }, 5),
    step({ name: "estimate", agent: "Analyst" }, 6),
    step(
      {
        name: "approval",
        agent: "Human reviewer",
        status: "waiting",
        finishedAt: null,
        durationMs: null,
      },
      7,
    ),
  ],
  plan: {
    tasks: ["Find commute-relevant features", "Draft push copy", "Check claims"],
    audienceAngle: "Calmer, more personal commutes during the festive rush.",
    channelPlan: [
      { channel: "push", objective: "Drive store visits", keyMessage: "ANC for the MRT" },
    ],
    researchQueries: ["battery life", "noise cancellation commute"],
  },
  evidence: {
    queries: ["battery life"],
    citations: [citation],
    keyFacts: [
      { statement: "Up to 5 h listening with ANC (wireless model)", citations: [citation.chunkId] },
    ],
    retrievalMode: "hybrid",
    fallbackReason: null,
  },
  variants: [pushVariant],
  estimate: {
    label: "Illustrative estimate",
    channels: [
      {
        channel: "push",
        reach: 2400,
        mediaCostUsd: 0,
        formula: "30,000 opted-in users x 8% open rate",
      },
    ],
    totalReach: 2400,
    totalMediaCostUsd: 0,
    costPerThousandReachedUsd: 0,
    assumptions: ["push: 30,000 opted-in users x 8% open rate"],
    caveat: "Planning assumptions, not measured results.",
  },
  approval: null,
  audit: [
    {
      id: "a1",
      runId: RUN_ID,
      actor: "system",
      action: "run.created",
      detail: "Demo Mode",
      createdAt: at(0),
    },
  ],
};
