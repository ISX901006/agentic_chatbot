import type { Violation } from "../run";

export interface BannedRule {
  rule: string;
  pattern: RegExp;
  message: string;
}

/**
 * Deterministic policy list (see knowledge/legal-claims.md). All hard failures:
 * an LLM judge score can never override these.
 */
export const BANNED_RULES: BannedRule[] = [
  {
    rule: "medical-claim",
    pattern:
      /hearing[- ]aids?|hearing protection|protects? (your )?hearing|improves? (your )?hearing|tinnitus|\bcures?\b|\btreats?\b|medical[- ]grade|clinically/i,
    message: "Medical or hearing-aid claims are not allowed.",
  },
  {
    rule: "unsupported-superlative",
    pattern:
      /\bbest\b(\s+\w+){0,2}\s+ever|world'?s best|\b#1\b|number one|\bperfect\b|unbeatable|revolutionary|best[- ]in[- ]class|guaranteed/i,
    message: "Unsupported superlative.",
  },
  {
    rule: "competitor-mention",
    pattern:
      /\b(samsung|galaxy buds|sony|bose|google|pixel buds|beats|jabra|sennheiser|nothing ear|huawei|xiaomi)\b/i,
    message: "Competitors must not be named or disparaged.",
  },
  {
    rule: "water-claim",
    pattern: /waterproof|swim-?proof|(?<!not for )\bswim(ming)?\b|underwater/i,
    message: "IP57 is water resistant, not waterproof or for swimming.",
  },
  {
    rule: "dark-pattern",
    pattern:
      /only \d+ left|selling out|last chance|\bhurry\b|ends (tonight|today|soon)|limited stock|while stocks last|don'?t miss out|act now/i,
    message: "Fake urgency or scarcity is not allowed.",
  },
  {
    rule: "fake-social-proof",
    pattern:
      /customers (say|love|agree)|\b\d(\.\d)? ?stars?\b|five-star|5-star|rated #?\d|testimonial/i,
    message: "Reviews, ratings or testimonials are not in the knowledge base.",
  },
  {
    rule: "exclusionary-language",
    pattern:
      /\bguys\b|for (men|women|girls|boys) only|real (men|women)|like a girl|ladies only|\bboomers?\b|old people|even your (grandma|grandpa|mum|mom|dad|parents)|cheapo|poor people/i,
    message: "Exclusionary or stereotyping language (fairness policy).",
  },
  {
    rule: "implied-endorsement",
    pattern:
      /endorsed by|official partner|approved by apple|in partnership with apple|apple recommends/i,
    message: "Copy must not imply endorsement.",
  },
];

export function checkBannedClaims(text: string): Violation[] {
  const out: Violation[] = [];
  for (const r of BANNED_RULES) {
    const m = r.pattern.exec(text);
    if (m) out.push({ rule: r.rule, severity: "hard", message: r.message, excerpt: m[0] });
  }
  return out;
}
