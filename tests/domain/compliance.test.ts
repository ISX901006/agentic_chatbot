import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { factTableSchema } from "@/domain/facts";
import { checkFacts } from "@/domain/compliance/fact-check";
import { checkBannedClaims } from "@/domain/compliance/banned-claims";
import { checkChannelRules } from "@/domain/compliance/channel-rules";
import { checkGrounding, complianceScore } from "@/domain/compliance/grounding";
import { evaluateDeterministic, judgeLayer, variantPasses } from "@/domain/compliance/evaluate";
import { extractNumericMentions } from "@/domain/compliance/numeric-claims";
import type { DraftVariant } from "@/domain/copy";

const facts = factTableSchema.parse(
  JSON.parse(readFileSync(path.join(process.cwd(), "knowledge/facts.json"), "utf8")),
);
const rules = (text: string) => checkFacts(text, facts).map((v) => `${v.severity}:${v.rule}`);

describe("claim checker (layer 3 facts)", () => {
  it("fails a variant claiming 30 hours battery", () => {
    expect(rules("Enjoy up to 30 hours of listening.")).toEqual(["hard:fact-battery"]);
  });

  it("passes the correct model-specific figure", () => {
    expect(rules("Up to 5 hours with ANC on (Wireless Charging Case model).")).toEqual([]);
    expect(rules("Up to 20 hours with the USB-C Charging Case.")).toEqual([]);
  });

  it("fails a real figure attributed to the wrong model", () => {
    expect(rules("Up to 22 hours with the USB-C Charging Case.")).toEqual(["hard:fact-battery"]);
  });

  it("checks each figure against the nearest model in a two-model sentence", () => {
    expect(
      rules("Up to 5 hours (Wireless Charging Case model) or up to 4 hours (USB-C model)."),
    ).toEqual([]);
  });

  it("warns (soft) when a model-specific figure names no model", () => {
    expect(rules("Up to 22 hours of listening.")).toEqual(["soft:battery-model-unspecified"]);
  });

  it("validates prices, currency label and model-price pairing", () => {
    expect(rules("US$129 for the USB-C model.")).toEqual([]);
    expect(rules("Only US$99 today.")).toEqual(["hard:fact-price"]);
    expect(rules("Wireless Charging Case model for US$129.")).toEqual(["hard:fact-price-model"]);
    expect(rules("From $129.")).toEqual(["soft:currency-label"]);
    expect(rules("Just S$179 in stores.")).toEqual(["hard:fact-local-price"]);
  });

  it("validates IP rating, chip, weight, quick charge and percentages", () => {
    expect(
      rules("IP57 rated, H2 chip, 4.3 g per earbud, 5 minutes for about 1 hour, 40% recycled."),
    ).toEqual([]);
    expect(rules("IP68 with the H1 chip")).toEqual(["hard:fact-ip", "hard:fact-chip"]);
    expect(rules("10 minutes of charge")).toEqual(["hard:fact-minutes"]);
  });

  it("does not treat product names as numeric claims", () => {
    expect(extractNumericMentions("AirPods 5 and AirPods Pro 3")).toEqual([]);
  });
});

describe("banned claims", () => {
  const banned = (t: string) => checkBannedClaims(t).map((v) => v.rule);
  it.each([
    ["The best AirPods ever.", "unsupported-superlative"],
    ["World's best earbuds", "unsupported-superlative"],
    ["Works like a hearing aid", "medical-claim"],
    ["Waterproof for the pool", "water-claim"],
    ["Way better than Sony", "competitor-mention"],
    ["Only 3 left, hurry!", "dark-pattern"],
    ["Customers love them: 5 stars", "fake-social-proof"],
    ["Hey guys, upgrade now", "exclusionary-language"],
    ["Endorsed by Apple", "implied-endorsement"],
  ])("flags %s", (text, rule) => {
    expect(banned(text)).toContain(rule);
  });

  it("allows truthful water-resistance wording", () => {
    expect(banned("IP57 sweat and water resistant, not for swimming.")).toEqual([]);
  });
});

describe("channel rules", () => {
  it("fails push over 90 chars and passes at exactly 90", () => {
    const push = (body: string) =>
      checkChannelRules({ channel: "push", title: "t", body, cta: "Open" });
    expect(push("x".repeat(91)).map((v) => v.rule)).toEqual(["push-length"]);
    expect(push("x".repeat(90))).toEqual([]);
  });

  it("fails email subject over 60 chars and missing CTA", () => {
    const v = checkChannelRules({
      channel: "email",
      subject: "s".repeat(61),
      preheader: "",
      headline: "h",
      body: "b",
      cta: " ",
    });
    expect(v.map((x) => x.rule).sort()).toEqual(["cta-required", "email-subject-length"]);
  });

  it("requires an Instagram hook first line and alt text", () => {
    const v = checkChannelRules({
      channel: "instagram",
      caption: "\nbody",
      hashtags: [],
      altText: "",
      cta: "Tap",
    });
    expect(v.map((x) => x.rule).sort()).toEqual(["instagram-alt-text", "instagram-hook"]);
  });
});

describe("grounding (layer 2)", () => {
  const ids = new Set(["airpods5-specs#battery", "airpods5-specs#models-and-price"]);

  it("requires 100% of numeric mentions to be covered by cited claims", () => {
    const r = checkGrounding(
      "Up to 5 hours. From US$129.",
      [{ text: "up to 5 hours", citations: ["airpods5-specs#battery"] }],
      ids,
    );
    expect(r.numericCovered).toBe(1);
    expect(r.numericTotal).toBe(2);
    expect(r.violations.map((v) => v.rule)).toEqual(["numeric-uncited"]);
  });

  it("rejects citations that are not in this run's evidence pack", () => {
    const r = checkGrounding(
      "Up to 5 hours.",
      [{ text: "up to 5 hours", citations: ["made-up#chunk"] }],
      ids,
    );
    expect(r.violations.map((v) => v.rule)).toEqual(["citation-unknown", "numeric-uncited"]);
  });
});

describe("evaluateDeterministic + judge layer", () => {
  const draft: DraftVariant = {
    copy: {
      channel: "push",
      title: "Calmer rides",
      body: "Up to 30 hours of music on the MRT.",
      cta: "Explore",
    },
    claims: [{ text: "Up to 30 hours of music", citations: ["airpods5-specs#battery"] }],
  };

  it("a hard failure cannot be overridden by a perfect judge score", () => {
    const verdict = evaluateDeterministic(draft, new Set(["airpods5-specs#battery"]), facts);
    expect(verdict.hardFailure).toBe(true);
    const perfect = { brandVoice: 5, audienceFit: 5, clarity: 5, reasons: ["great"] };
    expect(variantPasses(verdict.hardFailure, perfect)).toBe(false);
    expect(judgeLayer(perfect, true).status).toBe("skipped");
  });

  it("fails the judge layer below the threshold", () => {
    const low = { brandVoice: 3, audienceFit: 3, clarity: 4, reasons: ["meh"] };
    expect(judgeLayer(low, false).status).toBe("fail");
    expect(variantPasses(false, low)).toBe(false);
  });

  it("scores compliance from violation severities", () => {
    expect(complianceScore([])).toBe(100);
    expect(
      complianceScore([
        { rule: "a", severity: "hard", message: "" },
        { rule: "b", severity: "soft", message: "" },
      ]),
    ).toBe(65);
  });
});
