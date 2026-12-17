import { copyText, type DraftVariant } from "../copy";
import type { FactTable } from "../facts";
import { JUDGE_THRESHOLD, judgeAverage, type JudgeScore } from "../plan";
import type { ValidationLayerResult, Violation } from "../run";
import { checkBannedClaims } from "./banned-claims";
import { checkChannelRules, checkVoiceHeuristics } from "./channel-rules";
import { checkFacts } from "./fact-check";
import { checkGrounding, complianceScore } from "./grounding";

export interface DeterministicVerdict {
  violations: Violation[];
  layers: ValidationLayerResult[];
  hardFailure: boolean;
}

const describe = (v: Violation) =>
  `[${v.rule}] ${v.message}${v.excerpt ? ` ("${v.excerpt}")` : ""}`;

function layerStatus(violations: Violation[]): ValidationLayerResult["status"] {
  if (violations.some((v) => v.severity === "hard")) return "fail";
  return violations.length > 0 ? "warn" : "pass";
}

/** Layers 1-3 for one draft (layer 1 schema already passed when this runs). */
export function evaluateDeterministic(
  draft: DraftVariant,
  evidenceIds: Set<string>,
  facts: FactTable,
): DeterministicVerdict {
  const text = copyText(draft.copy);
  const grounding = checkGrounding(text, draft.claims, evidenceIds);
  const policy = [
    ...checkFacts(text, facts),
    ...checkBannedClaims(text),
    ...checkChannelRules(draft.copy),
    ...checkVoiceHeuristics(text),
  ];
  const coverage = `${grounding.numericCovered}/${grounding.numericTotal} numeric claims cited`;
  const layers: ValidationLayerResult[] = [
    { layer: 1, name: "Schema", status: "pass", details: [`Valid ${draft.copy.channel} schema`] },
    {
      layer: 2,
      name: "Grounding",
      status: layerStatus(grounding.violations),
      details: [coverage, ...grounding.violations.map(describe)],
    },
    {
      layer: 3,
      name: "Facts & policy",
      status: layerStatus(policy),
      details: policy.length
        ? policy.map(describe)
        : ["All figures match facts.json; no banned claims; channel rules met"],
    },
  ];
  const violations = [...grounding.violations, ...policy];
  return { violations, layers, hardFailure: violations.some((v) => v.severity === "hard") };
}

/** Layer 4: judge rubric. Never runs (or counts) when layers 1-3 have a hard failure. */
export function judgeLayer(judge: JudgeScore | null, hardFailure: boolean): ValidationLayerResult {
  if (hardFailure) {
    return {
      layer: 4,
      name: "Judge rubric",
      status: "skipped",
      details: ["Skipped: hard failure in layers 1-3 (judge cannot override)"],
    };
  }
  if (!judge)
    return {
      layer: 4,
      name: "Judge rubric",
      status: "fail",
      details: ["No judge score available"],
    };
  const avg = judgeAverage(judge);
  const ok = avg >= JUDGE_THRESHOLD;
  return {
    layer: 4,
    name: "Judge rubric",
    status: ok ? "pass" : "fail",
    details: [`Average ${avg} ${ok ? ">=" : "<"} ${JUDGE_THRESHOLD}`],
  };
}

export const pendingHumanLayer: ValidationLayerResult = {
  layer: 5,
  name: "Human approval",
  status: "skipped",
  details: ["Pending reviewer decision"],
};

/** A variant passes only if layers 1-3 have no hard failure AND the judge passes. */
export function variantPasses(hardFailure: boolean, judge: JudgeScore | null): boolean {
  return !hardFailure && judge !== null && judgeAverage(judge) >= JUDGE_THRESHOLD;
}

export { complianceScore };
