import {
  BRIEF_MAX_CHARS,
  BRIEF_MIN_CHARS,
  type CampaignControls,
  type Channel,
  type CreateRunInput,
  createRunInputSchema,
  DEFAULT_WORD_TARGET,
  type WordTarget,
} from "@/lib/contracts/campaign";

/** Pure composer state machine. No business rules: validation is the shared Zod schema. */
export interface ComposerState {
  brief: string;
  controls: CampaignControls;
  error: string | null;
}

export type ComposerAction =
  | { type: "setBrief"; brief: string }
  | { type: "toggleChannel"; channel: Channel }
  | { type: "setAudience"; audience: CampaignControls["audience"] }
  | { type: "setTone"; tone: CampaignControls["tone"] }
  | { type: "setWordTarget"; wordTarget: WordTarget }
  | { type: "applyExample"; brief: string; controls: ExampleControls }
  | { type: "setError"; error: string | null }
  | { type: "reset" };

/** Example briefs set channels, audience and tone; the chosen length is kept. */
export type ExampleControls = Omit<CampaignControls, "wordTarget">;

export const initialComposerState: ComposerState = {
  brief: "",
  controls: {
    channels: ["email", "instagram", "push"],
    audience: "mrt-commuter",
    tone: "playful-premium",
    wordTarget: DEFAULT_WORD_TARGET,
  },
  error: null,
};

/** Toggle a channel, keeping at least one selected (the API requires one). */
function toggle(channels: Channel[], channel: Channel): Channel[] {
  if (!channels.includes(channel)) return [...channels, channel];
  return channels.length > 1 ? channels.filter((c) => c !== channel) : channels;
}

export function composerReducer(state: ComposerState, action: ComposerAction): ComposerState {
  switch (action.type) {
    case "setBrief":
      return { ...state, brief: action.brief.slice(0, BRIEF_MAX_CHARS), error: null };
    case "toggleChannel":
      return {
        ...state,
        controls: { ...state.controls, channels: toggle(state.controls.channels, action.channel) },
        error: null,
      };
    case "setAudience":
      return { ...state, controls: { ...state.controls, audience: action.audience } };
    case "setTone":
      return { ...state, controls: { ...state.controls, tone: action.tone } };
    case "setWordTarget":
      return { ...state, controls: { ...state.controls, wordTarget: action.wordTarget } };
    case "applyExample":
      return {
        brief: action.brief,
        controls: { ...action.controls, wordTarget: state.controls.wordTarget },
        error: null,
      };
    case "setError":
      return { ...state, error: action.error };
    case "reset":
      return { ...initialComposerState, controls: state.controls };
  }
}

export type SubmitCheck = { ok: true; input: CreateRunInput } | { ok: false; error: string };

export function validateComposer(state: ComposerState): SubmitCheck {
  const parsed = createRunInputSchema.safeParse({ goal: state.brief, controls: state.controls });
  if (parsed.success) return { ok: true, input: parsed.data };
  return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid brief" };
}

export const briefCounter = (brief: string) => ({
  length: brief.length,
  max: BRIEF_MAX_CHARS,
  tooShort: brief.trim().length < BRIEF_MIN_CHARS,
});

export const EXAMPLE_BRIEFS: { label: string; brief: string; controls: ExampleControls }[] = [
  {
    label: "CNY on the MRT",
    brief:
      "Promote AirPods 5 to young professionals commuting on the MRT in Singapore for Chinese New Year. Email, Instagram and push. Playful but premium.",
    controls: {
      channels: ["email", "instagram", "push"],
      audience: "mrt-commuter",
      tone: "playful-premium",
    },
  },
  {
    label: "Back to school",
    brief:
      "Back-to-school campaign for university students in Singapore: focus on lecture-to-library focus and all-day battery. Instagram and push only.",
    controls: { channels: ["instagram", "push"], audience: "student", tone: "energetic" },
  },
  {
    label: "Year-end travel",
    brief:
      "Year-end travel push for frequent flyers leaving Changi: highlight noise cancellation on flights and charging the case. Email only, calm and premium.",
    controls: { channels: ["email"], audience: "frequent-flyer", tone: "calm-premium" },
  },
];
