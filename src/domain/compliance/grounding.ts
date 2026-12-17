import type { Claim } from "../copy";
import type { Violation } from "../run";
import { extractNumericMentions } from "./numeric-claims";

export interface GroundingResult {
  violations: Violation[];
  numericTotal: number;
  numericCovered: number;
}

function citationViolations(claim: Claim, evidenceIds: Set<string>): Violation[] {
  const out: Violation[] = [];
  const unknown = claim.citations.filter((id) => !evidenceIds.has(id));
  if (unknown.length > 0) {
    out.push({
      rule: "citation-unknown",
      severity: "hard",
      message: `Citation not in this run's evidence: ${unknown.join(", ")}`,
      excerpt: claim.text,
    });
  }
  if (claim.citations.length === 0) {
    out.push({
      rule: "citation-missing",
      severity: "hard",
      message: "Claim has no citation.",
      excerpt: claim.text,
    });
  }
  return out;
}

/**
 * Layer 2: every citation must exist in this run's evidence pack, every claim
 * needs at least one citation, and 100% of numeric mentions in the copy must
 * be covered by a validly cited claim containing the same figure.
 */
export function checkGrounding(
  copyText: string,
  claims: Claim[],
  evidenceIds: Set<string>,
): GroundingResult {
  const violations = claims.flatMap((c) => citationViolations(c, evidenceIds));
  const valid = claims.filter(
    (c) => c.citations.length > 0 && c.citations.every((id) => evidenceIds.has(id)),
  );
  const mentions = extractNumericMentions(copyText);
  let covered = 0;
  for (const m of mentions) {
    const ok = valid.some((c) =>
      extractNumericMentions(c.text).some((x) => x.kind === m.kind && x.value === m.value),
    );
    if (ok) covered++;
    else {
      violations.push({
        rule: "numeric-uncited",
        severity: "hard",
        message: `Numeric claim "${m.raw}" has no cited claim.`,
        excerpt: m.raw,
      });
    }
  }
  return { violations, numericTotal: mentions.length, numericCovered: covered };
}

export function complianceScore(violations: Violation[]): number {
  const hard = violations.filter((v) => v.severity === "hard").length;
  const soft = violations.length - hard;
  return Math.max(0, 100 - hard * 30 - soft * 5);
}
