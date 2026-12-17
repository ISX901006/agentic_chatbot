import { z } from "zod";

/** Limits shared by client and server so validation messages agree. */
export const BRIEF_MIN_CHARS = 20;
export const BRIEF_MAX_CHARS = 1200;

export const CHANNELS = ["email", "instagram", "push"] as const;
export const channelSchema = z.enum(CHANNELS);
export type Channel = z.infer<typeof channelSchema>;

export const AUDIENCES = [
  "mrt-commuter",
  "student",
  "young-professional",
  "fitness",
  "frequent-flyer",
] as const;
export const audienceSchema = z.enum(AUDIENCES);
export type AudienceId = z.infer<typeof audienceSchema>;

export const TONES = ["playful-premium", "calm-premium", "energetic", "informative"] as const;
export const toneSchema = z.enum(TONES);
export type Tone = z.infer<typeof toneSchema>;

/** Output length target in words. Applies to the email body and the Instagram
 * caption; push follows its 90-character channel limit instead. */
export const WORD_TARGETS = [50, 100, 150, 250, 400] as const;
export const wordTargetSchema = z.literal(WORD_TARGETS);
export type WordTarget = z.infer<typeof wordTargetSchema>;
export const DEFAULT_WORD_TARGET: WordTarget = 150;
export const PUSH_MAX_CHARS = 90;

export const formatLengthTarget = (target: WordTarget) =>
  `${target} words (Email, Instagram) · Push ≤ ${PUSH_MAX_CHARS} characters`;

export const CHANNEL_LABELS: Record<Channel, string> = {
  email: "Email",
  instagram: "Instagram",
  push: "Push notification",
};

export const AUDIENCE_LABELS: Record<AudienceId, string> = {
  "mrt-commuter": "MRT commuters",
  student: "Students",
  "young-professional": "Young professionals",
  fitness: "Fitness enthusiasts",
  "frequent-flyer": "Frequent flyers",
};

export const TONE_LABELS: Record<Tone, string> = {
  "playful-premium": "Playful but premium",
  "calm-premium": "Calm and premium",
  energetic: "Energetic",
  informative: "Informative",
};

export const campaignControlsSchema = z.object({
  channels: z.array(channelSchema).min(1, "Pick at least one channel").max(3),
  audience: audienceSchema,
  tone: toneSchema,
  wordTarget: wordTargetSchema,
});
export type CampaignControls = z.infer<typeof campaignControlsSchema>;

/** Input guardrail at the API boundary: length cap and trimmed text. */
export const createRunInputSchema = z.object({
  goal: z
    .string()
    .trim()
    .min(BRIEF_MIN_CHARS, `Brief must be at least ${BRIEF_MIN_CHARS} characters`)
    .max(BRIEF_MAX_CHARS, `Brief must be at most ${BRIEF_MAX_CHARS} characters`),
  controls: campaignControlsSchema,
});
export type CreateRunInput = z.infer<typeof createRunInputSchema>;

export const rejectInputSchema = z.object({
  reason: z.string().trim().min(5, "Please give a reason (min 5 characters)").max(500),
});
export type RejectInput = z.infer<typeof rejectInputSchema>;

/** Follow-up instruction that continues the same run (POST /api/runs/:id/refine). */
export const REFINE_MIN_CHARS = 5;
export const REFINE_MAX_CHARS = 500;
export const refineInputSchema = z.object({
  instruction: z
    .string()
    .trim()
    .min(REFINE_MIN_CHARS, `Please write an instruction (min ${REFINE_MIN_CHARS} characters)`)
    .max(REFINE_MAX_CHARS),
});
export type RefineInput = z.infer<typeof refineInputSchema>;

export const RUN_STATUSES = [
  "queued",
  "running",
  "awaiting_approval",
  "escalated",
  "published",
  "rejected",
  "failed",
  "cancelled",
] as const;
export type RunStatus = (typeof RUN_STATUSES)[number];

export const ACTIVE_STATUSES: readonly RunStatus[] = ["queued", "running"];
export const isActiveStatus = (s: RunStatus) => ACTIVE_STATUSES.includes(s);

export type ProviderMode = "openai" | "demo";
