import type { CampaignControls, Channel } from "@/domain/campaign";
import { copyText, type DraftVariant } from "@/domain/copy";
import {
  complianceScore,
  evaluateDeterministic,
  judgeLayer,
  pendingHumanLayer,
  variantPasses,
  type DeterministicVerdict,
} from "@/domain/compliance/evaluate";
import type { FactTable } from "@/domain/facts";
import type { JudgeScore } from "@/domain/plan";
import type { ValidationLayerResult, Violation } from "@/domain/run";
import type { LlmProvider } from "@/server/providers/llm";
import { judgeBatchSchema, type JudgeBatch } from "./contracts";
import { controlsLine, renderBrief, SYSTEM_BASE } from "./prompts";
import { generateValidated, SchemaValidationError } from "./structured";
import type { AgentResult } from "./types";

export interface GuardedVariant {
  draft: DraftVariant;
  violations: Violation[];
  judge: JudgeScore | null;
  validation: ValidationLayerResult[];
  passed: boolean;
  complianceScore: number;
}

const RUBRIC = `Score each variant 1-5 (integers) on brandVoice (clear, confident, premium, inclusive), audienceFit (speaks to the selected audience and season), clarity (one idea, clear CTA). Give 1-3 short reasons. Return JSON: {"scores":[{"channel":"email"|"instagram"|"push","brandVoice":n,"audienceFit":n,"clarity":n,"reasons":[string]}]}`;

async function judge(
  llm: LlmProvider,
  goal: string,
  controls: CampaignControls,
  drafts: DraftVariant[],
  signal?: AbortSignal,
) {
  const variants = drafts.map((d) => ({ channel: d.copy.channel, text: copyText(d.copy) }));
  const prompt = `${renderBrief(goal)}\n${controlsLine(controls)}\n${variants.map((v) => `<variant channel="${v.channel}">\n${v.text}\n</variant>`).join("\n")}\n${RUBRIC}`;
  try {
    const r = await generateValidated(
      llm,
      { task: "judge", system: SYSTEM_BASE, prompt, input: { goal, controls, variants }, signal },
      judgeBatchSchema,
    );
    return r;
  } catch (err) {
    if (err instanceof SchemaValidationError) return null;
    throw err;
  }
}

function combine(
  draft: DraftVariant,
  det: DeterministicVerdict,
  batch: JudgeBatch | null,
): GuardedVariant {
  const score = det.hardFailure
    ? null
    : (batch?.scores.find((s) => s.channel === draft.copy.channel) ?? null);
  const judgeScore = score
    ? {
        brandVoice: score.brandVoice,
        audienceFit: score.audienceFit,
        clarity: score.clarity,
        reasons: score.reasons,
      }
    : null;
  return {
    draft,
    violations: det.violations,
    judge: judgeScore,
    validation: [...det.layers, judgeLayer(judgeScore, det.hardFailure), pendingHumanLayer],
    passed: variantPasses(det.hardFailure, judgeScore),
    complianceScore: complianceScore(det.violations),
  };
}

/**
 * Brand Guardian (hybrid). Deterministic layers 2-3 first; the LLM judge
 * (layer 4) only scores variants with no hard failure, so it can never
 * override one, and we do not spend tokens judging copy that must be redone.
 */
export async function runGuardian(
  deps: { llm: LlmProvider; facts: FactTable },
  input: {
    goal: string;
    controls: CampaignControls;
    drafts: DraftVariant[];
    evidenceIds: Set<string>;
  },
  signal?: AbortSignal,
): Promise<AgentResult<GuardedVariant[]>> {
  const verdicts = input.drafts.map((d) => ({
    d,
    det: evaluateDeterministic(d, input.evidenceIds, deps.facts),
  }));
  const clean = verdicts.filter((v) => !v.det.hardFailure).map((v) => v.d);
  const judged =
    clean.length > 0 ? await judge(deps.llm, input.goal, input.controls, clean, signal) : null;
  const guarded = verdicts.map((v) => combine(v.d, v.det, judged?.data ?? null));
  const failing = guarded.filter((g) => !g.passed).map((g) => g.draft.copy.channel);
  return {
    output: guarded,
    toolCalls: [],
    usage: judged?.usage ?? [],
    validation: [
      ...guarded
        .filter((g) => !g.passed)
        .flatMap((g) =>
          g.validation
            .filter((l) => l.status === "fail")
            .map((l) => ({ ...l, name: `${g.draft.copy.channel} · ${l.name}` })),
        ),
      ...(judged ? [{ ...judged.layer, name: "Judge schema" }] : []),
    ],
    verdict: failing.length
      ? {
          status: "failed",
          message: `${failing.length} variant(s) need revision: ${failing.join(", ")}`,
        }
      : undefined,
  };
}

/** Feedback the copywriter receives for each failing channel. */
export function revisionFeedback(
  guarded: GuardedVariant[],
): { channel: Channel; issues: string[] }[] {
  return guarded
    .filter((g) => !g.passed)
    .map((g) => ({
      channel: g.draft.copy.channel,
      issues: [
        ...g.violations.map(
          (v) =>
            `${v.severity.toUpperCase()} ${v.rule}: ${v.message}${v.excerpt ? ` ("${v.excerpt}")` : ""}`,
        ),
        ...(g.judge && g.validation.some((l) => l.layer === 4 && l.status === "fail")
          ? g.judge.reasons.map((r) => `Judge: ${r}`)
          : []),
      ],
    }));
}
