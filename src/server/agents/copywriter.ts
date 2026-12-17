import { TONE_LABELS, type Channel } from "@/domain/campaign";
import { copywriterOutputSchema, type DraftVariant } from "@/domain/copy";
import type { LlmProvider } from "@/server/providers/llm";
import type { DraftInput } from "./contracts";
import { COPY_RULES, controlsLine, renderBrief, renderDocuments, SYSTEM_BASE } from "./prompts";
import { generateValidated } from "./structured";
import type { AgentResult } from "./types";

const SHAPE = `{"variants": [{"copy": EMAIL|INSTAGRAM|PUSH, "claims": [{"text": string (exact phrase from the copy), "citations": [document id]}]}]}
EMAIL = {"channel":"email","subject":string,"preheader":string,"headline":string,"body":string,"cta":string}
INSTAGRAM = {"channel":"instagram","caption":string (first line = hook, then newline),"hashtags":string[],"altText":string,"cta":string}
PUSH = {"channel":"push","title":string,"body":string,"cta":string}`;

/** Layer-1 schema for this request: exactly one variant per requested channel. */
export function draftSchemaFor(channels: Channel[]) {
  return copywriterOutputSchema.refine(
    (o) =>
      channels.every((c) => o.variants.filter((v) => v.copy.channel === c).length === 1) &&
      o.variants.length === channels.length,
    { message: `Return exactly one variant for each of: ${channels.join(", ")}` },
  );
}

function feedbackBlock(input: DraftInput): string {
  if (input.feedback.length === 0) return "";
  const lines = input.feedback.map((f) => `- ${f.channel}: ${f.issues.join(" | ")}`);
  return `\nREVISION ${input.attempt - 1}: fix every issue below; keep what already works.\n${lines.join("\n")}`;
}

/**
 * Copywriter (LLM, structured output). Every factual claim must carry
 * citation chunk IDs from this run's evidence. Invalid output after one
 * repair throws, so the step fails visibly instead of shipping made-up copy.
 */
export async function runCopywriter(
  llm: LlmProvider,
  input: DraftInput,
  signal?: AbortSignal,
): Promise<AgentResult<DraftVariant[]>> {
  const facts = input.keyFacts
    .map((f) => `- ${f.statement} [${f.citations.join(", ")}]`)
    .join("\n");
  const prompt = [
    renderBrief(input.goal),
    controlsLine(input.controls),
    `Audience angle: ${input.plan.audienceAngle}`,
    `Channel plan: ${JSON.stringify(input.plan.channelPlan)}`,
    `Key facts:\n${facts}`,
    renderDocuments(input.chunks, 500),
    `Rules:\n${COPY_RULES}`,
    `Write in English, tone "${TONE_LABELS[input.controls.tone]}". One variant per channel: ${input.controls.channels.join(", ")}.${feedbackBlock(input)}`,
    `Return JSON: ${SHAPE}`,
  ].join("\n\n");
  const r = await generateValidated(
    llm,
    { task: "draft", system: SYSTEM_BASE, prompt, input, signal },
    draftSchemaFor(input.controls.channels),
  );
  return { output: r.data.variants, toolCalls: [], validation: [r.layer], usage: r.usage };
}
