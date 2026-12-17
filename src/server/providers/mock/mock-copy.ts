import type { Channel } from "@/domain/campaign";
import type { CopywriterOutput, DraftVariant } from "@/domain/copy";
import type { JudgeInput, JudgeBatch, DraftInput } from "@/server/agents/contracts";
import { AUDIENCE_MOMENT, detectSeason, type Season } from "./mock-plan";

const C = {
  battery: "airpods5-specs#battery",
  price: "airpods5-specs#models-and-price",
  quick: "airpods5-specs#quick-charge",
  anc: "airpods5-features#active-noise-cancellation",
  transparency: "airpods5-features#adaptive-audio-and-transparency",
};

const SEASON_COPY: Record<Season, { subject: string; hook: string; line: string; tag: string }> = {
  cny: {
    subject: "Fresh starts, calmer commutes this CNY",
    hook: "New year, new soundtrack for the ride.",
    line: "Between reunion dinners and visits across the island,",
    tag: "ChineseNewYear",
  },
  school: {
    subject: "Focus mode for the new semester",
    hook: "New semester, same playlist, less noise.",
    line: "From lecture halls to late-night revision,",
    tag: "BackToSchool",
  },
  travel: {
    subject: "Calmer journeys, gate to gate",
    hook: "Take-off sounds better with less cabin noise.",
    line: "From the departure hall to your seat,",
    tag: "TravelSeason",
  },
  generic: {
    subject: "Meet AirPods 5: open-fit, with ANC",
    hook: "Open-fit comfort meets noise cancellation.",
    line: "Wherever your day takes you,",
    tag: "EverydayAudio",
  },
};

const BATTERY_CLAIM = {
  text: "up to 5 hours of listening with ANC on (Wireless Charging Case model)",
  citations: [C.battery],
};

function email(season: Season, moment: string, flawed: boolean): DraftVariant {
  const s = SEASON_COPY[season];
  return {
    copy: {
      channel: "email",
      subject: s.subject,
      preheader: "Two models, honest battery figures, open-fit comfort.",
      headline: flawed ? "The best earbuds ever for your commute" : `AirPods 5, made for ${moment}`,
      body: `${s.line} AirPods 5 bring Active Noise Cancellation to ${moment}, with Transparency mode when you need to hear what is around you. Get up to 5 hours of listening with ANC on with the Wireless Charging Case model, or up to 4 hours with the USB-C model. 5 minutes in the case gives about 1 hour. Available at US$129 (USB-C model) or US$149 (Wireless Charging Case model).`,
      cta: "Find your pair",
    },
    claims: [
      {
        text: "Active Noise Cancellation and Transparency mode",
        citations: [C.anc, C.transparency],
      },
      BATTERY_CLAIM,
      { text: "up to 4 hours with the USB-C model", citations: [C.battery] },
      { text: "5 minutes in the case gives about 1 hour", citations: [C.quick] },
      {
        text: "US$129 (USB-C model) or US$149 (Wireless Charging Case model)",
        citations: [C.price],
      },
    ],
  };
}

function instagram(season: Season, moment: string, flawed: boolean): DraftVariant {
  const s = SEASON_COPY[season];
  const body = `AirPods 5 pair open-fit comfort with Active Noise Cancellation, so the background fades and your playlist steps forward on ${moment}. Up to 5 hours of listening with ANC on (Wireless Charging Case model).`;
  return {
    copy: {
      channel: "instagram",
      caption: `${s.hook}\n${body}${flawed ? "\nThe best AirPods ever, for every journey." : ""}`,
      hashtags: ["AirPods5", s.tag, "SingaporeLife"],
      altText: "Illustration of two white earbuds on a warm gradient with a red festive circle.",
      cta: "Tap the link to compare both models",
    },
    claims: [
      { text: "Active Noise Cancellation with open-fit comfort", citations: [C.anc] },
      BATTERY_CLAIM,
    ],
  };
}

function push(flawed: boolean): DraftVariant {
  return {
    copy: {
      channel: "push",
      title: "Your soundtrack, upgraded",
      body: flawed
        ? "The best earbuds ever: AirPods 5 with ANC and up to 5 hours of listening on every single ride."
        : "AirPods 5 with ANC: up to 5 hours listening (Wireless Charging Case model).",
      cta: "Explore AirPods 5",
    },
    claims: [
      { text: "up to 5 hours listening (Wireless Charging Case model)", citations: [C.battery] },
    ],
  };
}

/**
 * Demo Mode copywriter. On the FIRST attempt it deliberately seeds one policy
 * violation into one channel so reviewers can watch the Guardian catch it and
 * the revision loop fix it (documented in ADR-003). Revisions are clean.
 */
export function mockDraft(input: DraftInput): CopywriterOutput {
  const season = detectSeason(input.goal);
  const moment = AUDIENCE_MOMENT[input.controls.audience];
  const order: Channel[] = ["instagram", "push", "email"];
  const flawedChannel =
    input.attempt === 1 ? order.find((c) => input.controls.channels.includes(c)) : undefined;
  const build: Record<Channel, (f: boolean) => DraftVariant> = {
    email: (f) => email(season, moment, f),
    instagram: (f) => instagram(season, moment, f),
    push: (f) => push(f),
  };
  return { variants: input.controls.channels.map((c) => build[c](c === flawedChannel)) };
}

/** Demo Mode judge: transparent heuristics, clearly labelled as such in every reason. */
export function mockJudge(input: JudgeInput): JudgeBatch {
  return {
    scores: input.variants.map((v) => {
      const bangs = (v.text.match(/!/g) ?? []).length;
      const mentionsMoment =
        v.text.includes(AUDIENCE_MOMENT[input.controls.audience]) || v.channel === "push";
      return {
        channel: v.channel,
        brandVoice: bangs > 1 ? 3 : 4,
        audienceFit: mentionsMoment ? 5 : 4,
        clarity: v.text.length < 700 ? 5 : 4,
        reasons: [
          "Demo Mode heuristic judge (not an LLM): checks tone markers, audience moment and length.",
          mentionsMoment
            ? "Speaks to the selected audience moment."
            : "Audience moment could be more specific.",
        ],
      };
    }),
  };
}
