import { AUDIENCE_LABELS, CHANNEL_LABELS, type AudienceId } from "@/domain/campaign";
import type { Plan, ResearcherOutput } from "@/domain/plan";
import type { PlanInput, ResearchInput } from "@/server/agents/contracts";

export type Season = "cny" | "school" | "travel" | "generic";

export function detectSeason(goal: string): Season {
  const g = goal.toLowerCase();
  if (/chinese new year|\bcny\b|lunar new year/.test(g)) return "cny";
  if (/school|semester|student|university/.test(g)) return "school";
  if (/travel|flight|flyer|changi|holiday/.test(g)) return "travel";
  return "generic";
}

export const AUDIENCE_MOMENT: Record<AudienceId, string> = {
  "mrt-commuter": "your MRT ride",
  student: "library sessions and lectures",
  "young-professional": "the commute and back-to-back calls",
  fitness: "runs along the park connector",
  "frequent-flyer": "long flights out of Changi",
};

/** Deterministic planner output (Demo Mode). */
export function mockPlan(input: PlanInput): Plan {
  const { controls } = input;
  const season = detectSeason(input.goal);
  const audience = AUDIENCE_LABELS[controls.audience];
  return {
    tasks: [
      `Find features that matter to ${audience.toLowerCase()}`,
      "Retrieve exact battery, price and model facts",
      `Draft ${controls.channels.map((c) => CHANNEL_LABELS[c].toLowerCase()).join(", ")} copy with citations`,
      "Check claims, channel rules and inclusive language",
      "Estimate reach with stated assumptions",
    ],
    audienceAngle: `A calmer, more personal soundtrack for ${AUDIENCE_MOMENT[controls.audience]}${season === "cny" ? " during the festive rush" : ""}, without losing awareness of surroundings.`,
    channelPlan: controls.channels.map((channel) => ({
      channel,
      objective:
        channel === "email"
          ? "Explain the two models clearly"
          : channel === "instagram"
            ? "Stop the scroll with a seasonal hook"
            : "One timely reminder with a clear CTA",
      keyMessage:
        "Active Noise Cancellation with open-fit comfort, honest battery figures per model",
    })),
    researchQueries: [
      `${audience} ${AUDIENCE_MOMENT[controls.audience]}`,
      "noise cancellation transparency station announcements",
      "battery hours quick charge models price",
      season === "generic"
        ? "brand voice inclusive language"
        : `${season === "cny" ? "Chinese New Year" : season === "school" ? "back to school" : "year-end travel"} seasonal campaign`,
      "channel rules push email instagram",
    ],
  };
}

const FACT_CITATIONS: { statement: string; chunkId: string }[] = [
  {
    statement:
      "Up to 4 hours listening with ANC on (USB-C model); up to 5 hours (Wireless Charging Case model)",
    chunkId: "airpods5-specs#battery",
  },
  {
    statement: "US$129 (USB-C Charging Case) and US$149 (Wireless Charging Case) US list prices",
    chunkId: "airpods5-specs#models-and-price",
  },
  {
    statement: "5 minutes in the case gives about 1 hour of listening",
    chunkId: "airpods5-specs#quick-charge",
  },
  {
    statement: "Active Noise Cancellation reduces train rumble; it does not remove all sound",
    chunkId: "airpods5-features#active-noise-cancellation",
  },
  {
    statement: "Transparency mode lets in surrounding sound such as station announcements",
    chunkId: "airpods5-features#adaptive-audio-and-transparency",
  },
  {
    statement: "IP57 dust, sweat and water resistance; not for swimming",
    chunkId: "airpods5-specs#design-and-durability",
  },
];

/** Deterministic researcher synthesis: only facts whose source chunk was actually retrieved. */
export function mockResearch(input: ResearchInput): ResearcherOutput {
  const ids = new Set(input.chunks.map((c) => c.id));
  const keyFacts = FACT_CITATIONS.filter((f) => ids.has(f.chunkId)).map((f) => ({
    statement: f.statement,
    citations: [f.chunkId],
  }));
  if (keyFacts.length === 0 && input.chunks[0]) {
    keyFacts.push({ statement: input.chunks[0].title, citations: [input.chunks[0].id] });
  }
  return { keyFacts };
}
