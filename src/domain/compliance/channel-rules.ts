import type { ChannelCopy } from "../copy";
import type { Violation } from "../run";

export const CHANNEL_LIMITS = {
  pushBodyMax: 90,
  emailSubjectMax: 60,
  instagramHookMax: 125,
  instagramHashtagsMax: 5,
  emailBodyWordsMax: 120,
} as const;

const hard = (rule: string, message: string): Violation => ({ rule, severity: "hard", message });
const soft = (rule: string, message: string): Violation => ({ rule, severity: "soft", message });

function emailRules(copy: Extract<ChannelCopy, { channel: "email" }>): Violation[] {
  const v: Violation[] = [];
  if (copy.subject.length > CHANNEL_LIMITS.emailSubjectMax) {
    v.push(
      hard(
        "email-subject-length",
        `Email subject is ${copy.subject.length} chars (max ${CHANNEL_LIMITS.emailSubjectMax}).`,
      ),
    );
  }
  const words = copy.body.split(/\s+/).filter(Boolean).length;
  if (words > CHANNEL_LIMITS.emailBodyWordsMax)
    v.push(
      soft(
        "email-body-length",
        `Email body is ${words} words (aim for <= ${CHANNEL_LIMITS.emailBodyWordsMax}).`,
      ),
    );
  return v;
}

function instagramRules(copy: Extract<ChannelCopy, { channel: "instagram" }>): Violation[] {
  const v: Violation[] = [];
  const hook = copy.caption.split("\n")[0]?.trim() ?? "";
  if (hook.length === 0)
    v.push(hard("instagram-hook", "Instagram caption needs a hook in the first line."));
  else if (hook.length > CHANNEL_LIMITS.instagramHookMax) {
    v.push(
      hard(
        "instagram-hook",
        `First line is ${hook.length} chars; the hook must fit before the cut-off (${CHANNEL_LIMITS.instagramHookMax}).`,
      ),
    );
  }
  if (copy.altText.trim().length === 0)
    v.push(hard("instagram-alt-text", "Alt text is required for accessibility."));
  if (copy.hashtags.length > CHANNEL_LIMITS.instagramHashtagsMax)
    v.push(
      soft("instagram-hashtags", `Use at most ${CHANNEL_LIMITS.instagramHashtagsMax} hashtags.`),
    );
  return v;
}

function pushRules(copy: Extract<ChannelCopy, { channel: "push" }>): Violation[] {
  if (copy.body.length <= CHANNEL_LIMITS.pushBodyMax) return [];
  return [
    hard(
      "push-length",
      `Push body is ${copy.body.length} chars (max ${CHANNEL_LIMITS.pushBodyMax}).`,
    ),
  ];
}

/** Channel format rules (layer 3). CTA is required on every channel. */
export function checkChannelRules(copy: ChannelCopy): Violation[] {
  const v: Violation[] =
    copy.cta.trim().length === 0 ? [hard("cta-required", "A call to action is required.")] : [];
  switch (copy.channel) {
    case "email":
      return [...v, ...emailRules(copy)];
    case "instagram":
      return [...v, ...instagramRules(copy)];
    case "push":
      return [...v, ...pushRules(copy)];
  }
}

/** Brand-voice heuristics that only warn (soft). */
export function checkVoiceHeuristics(text: string): Violation[] {
  const v: Violation[] = [];
  const bangs = (text.match(/!/g) ?? []).length;
  if (bangs > 2)
    v.push(soft("voice-exclamations", `${bangs} exclamation marks; keep it premium (max 2).`));
  if (/\b[A-Z]{5,}\b/.test(text.replace(/\bUSB-C\b|\bIP57\b/g, "")))
    v.push(soft("voice-all-caps", "Avoid all-caps shouting."));
  return v;
}
