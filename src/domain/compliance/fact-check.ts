import type { FactTable, ModelKey } from "../facts";
import type { Violation } from "../run";
import { extractNumericMentions, type NumericMention } from "./numeric-claims";

const MODEL_KEYS: ModelKey[] = ["standard", "wireless"];

/** Locate model mentions (by alias or price) so figures can be checked per model. */
function modelMentions(text: string, facts: FactTable): { model: ModelKey; index: number }[] {
  const out: { model: ModelKey; index: number }[] = [];
  const lower = text.toLowerCase();
  for (const model of MODEL_KEYS) {
    const m = facts.models[model];
    const needles = [...m.aliases, `$${m.priceUsd}`].map((a) => a.toLowerCase());
    for (const needle of needles) {
      for (let i = lower.indexOf(needle); i >= 0; i = lower.indexOf(needle, i + 1)) {
        out.push({ model, index: i });
      }
    }
  }
  return out;
}

/** Sentence bounds around a position (split on ". ", newline). */
function sentenceBounds(text: string, index: number): [number, number] {
  const start = Math.max(text.lastIndexOf(". ", index), text.lastIndexOf("\n", index)) + 1;
  const candidates = [text.indexOf(". ", index), text.indexOf("\n", index)].filter((i) => i >= 0);
  return [start, candidates.length ? Math.min(...candidates) : text.length];
}

/** Nearest model mention within the same sentence, if any. */
export function modelFor(mention: NumericMention, text: string, facts: FactTable): ModelKey | null {
  const [start, end] = sentenceBounds(text, mention.index);
  const candidates = modelMentions(text, facts).filter((m) => m.index >= start && m.index < end);
  if (candidates.length === 0) return null;
  const distance = (i: number) => Math.abs(i - mention.index);
  candidates.sort((a, b) => distance(a.index) - distance(b.index));
  return candidates[0].model;
}

function allowedHours(facts: FactTable, model: ModelKey | null): Set<number> {
  const models = model ? [facts.models[model]] : MODEL_KEYS.map((k) => facts.models[k]);
  const values = models.flatMap((m) => [
    m.battery.ancOnHours,
    m.battery.ancOnWithCaseHours,
    m.battery.ancOffHours,
  ]);
  return new Set([...values, facts.shared.quickChargeHours]);
}

const violation = (
  severity: Violation["severity"],
  rule: string,
  message: string,
  excerpt: string,
): Violation => ({
  rule,
  severity,
  message,
  excerpt,
});

function checkHours(m: NumericMention, text: string, facts: FactTable): Violation[] {
  const value = Number(m.value);
  const model = modelFor(m, text, facts);
  if (!allowedHours(facts, model).has(value)) {
    const where = model ? ` for the ${facts.models[model].name}` : "";
    return [
      violation("hard", "fact-battery", `${value} hours does not match facts.json${where}.`, m.raw),
    ];
  }
  const shared = MODEL_KEYS.every((k) => allowedHours(facts, k).has(value));
  if (model || shared) return [];
  return [
    violation(
      "soft",
      "battery-model-unspecified",
      `${value} hours differs by model; name the model.`,
      m.raw,
    ),
  ];
}

function checkPrice(m: NumericMention, text: string, facts: FactTable): Violation[] {
  const value = Number(m.value);
  const prices = MODEL_KEYS.map((k) => facts.models[k].priceUsd);
  if (!prices.includes(value)) {
    return [
      violation("hard", "fact-price", `Price ${m.raw} is not a list price in facts.json.`, m.raw),
    ];
  }
  // Mask the price itself so it does not count as its own model mention.
  const masked =
    text.slice(0, m.index) + " ".repeat(m.raw.length) + text.slice(m.index + m.raw.length);
  const model = modelFor(m, masked, facts);
  if (model && facts.models[model].priceUsd !== value) {
    return [
      violation(
        "hard",
        "fact-price-model",
        `${m.raw} is not the price of the ${facts.models[model].name}.`,
        m.raw,
      ),
    ];
  }
  if (/^US\$/i.test(m.raw)) return [];
  return [violation("soft", "currency-label", "Label prices as US$ (USD list price).", m.raw)];
}

function checkSimple(m: NumericMention, facts: FactTable): Violation[] {
  const s = facts.shared;
  const n = Number(m.value);
  const rules: Partial<Record<NumericMention["kind"], { ok: boolean; message: string }>> = {
    minutes: {
      ok: n === s.quickChargeMinutes,
      message: `Only "${s.quickChargeMinutes} minutes = about ${s.quickChargeHours} hour" is supported.`,
    },
    percent: {
      ok: [s.recycledContentPercent, s.fiberBasedPackagingPercent].includes(n),
      message: "Percentage is not in facts.json.",
    },
    grams: {
      ok: n === s.weightPerEarbudGrams,
      message: `Weight must be ${s.weightPerEarbudGrams} g per earbud.`,
    },
    ip: {
      ok: `IP${m.value}`.toUpperCase() === s.ipRating,
      message: `Rating must be ${s.ipRating}.`,
    },
    chip: { ok: `H${m.value}` === s.chip, message: `Chip must be ${s.chip}.` },
    bluetooth: {
      ok: m.value === s.bluetooth,
      message: `Bluetooth version must be ${s.bluetooth}.`,
    },
    "local-price": {
      ok: false,
      message: "Singapore pricing is not in the knowledge base; use US$ list prices only.",
    },
  };
  const r = rules[m.kind];
  return r && !r.ok ? [violation("hard", `fact-${m.kind}`, r.message, m.raw)] : [];
}

/** Layer 3: compare every numeric/spec mention in the copy against facts.json. */
export function checkFacts(text: string, facts: FactTable): Violation[] {
  return extractNumericMentions(text).flatMap((m) => {
    if (m.kind === "hours") return checkHours(m, text, facts);
    if (m.kind === "price") return checkPrice(m, text, facts);
    return checkSimple(m, facts);
  });
}
