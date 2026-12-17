export type NumericKind =
  | "hours"
  | "minutes"
  | "price"
  | "local-price"
  | "percent"
  | "grams"
  | "ip"
  | "chip"
  | "bluetooth";

export interface NumericMention {
  kind: NumericKind;
  raw: string;
  value: string;
  index: number;
}

const PATTERNS: { kind: NumericKind; re: RegExp }[] = [
  { kind: "local-price", re: /(?<![A-Za-z])(?:S\$|SGD\s?)\s?(\d+(?:\.\d+)?)/gi },
  { kind: "price", re: /(?<![A-Za-z])(?:US)?\$\s?(\d+(?:\.\d+)?)/gi },
  { kind: "hours", re: /(\d+(?:\.\d+)?)\s*(?:-\s*)?(?:hours?|hrs?|h)\b/gi },
  { kind: "minutes", re: /(\d+)\s*(?:-\s*)?(?:minutes?|mins?)\b/gi },
  { kind: "percent", re: /(\d+(?:\.\d+)?)\s*(?:%|percent)/gi },
  { kind: "grams", re: /(\d+(?:\.\d+)?)\s*(?:g|grams?)\b/gi },
  { kind: "ip", re: /\bIP(\d{2}|X\d)\b/gi },
  { kind: "chip", re: /\bH(\d+)\s+chip\b/gi },
  { kind: "bluetooth", re: /Bluetooth\s*(\d+(?:\.\d+)?)/gi },
];

/**
 * Extracts numeric/spec mentions with units (input to layers 2 and 3). Product
 * names like "AirPods 5" carry no unit, so they are not treated as claims.
 */
export function extractNumericMentions(text: string): NumericMention[] {
  const found: NumericMention[] = [];
  for (const { kind, re } of PATTERNS) {
    for (const m of text.matchAll(re)) {
      const index = m.index ?? 0;
      // "S$129" also matches the generic "$129" pattern; keep only the local-price match.
      const shadowed = found.some((f) => f.kind === "local-price" && Math.abs(f.index - index) <= 4);
      if (kind === "price" && shadowed) continue;
      found.push({ kind, raw: m[0], value: m[1], index });
    }
  }
  return found.sort((a, b) => a.index - b.index);
}
