import { describe, expect, it } from "vitest";
import { ESTIMATE_ASSUMPTIONS, estimateCampaign, formatEstimateLine } from "@/domain/estimate";

describe("Analyst estimate maths", () => {
  it("computes email reach as list size x open rate", () => {
    const e = estimateCampaign(["email"]);
    expect(e.totalReach).toBe(5000);
    expect(e.totalMediaCostUsd).toBe(0);
    expect(e.costPerThousandReachedUsd).toBe(0);
  });

  it("computes Instagram reach from budget, CPM and frequency", () => {
    // 1500 / 6 * 1000 = 250,000 impressions; / 2.5 = 100,000 reach
    const e = estimateCampaign(["instagram"]);
    expect(e.totalReach).toBe(100_000);
    expect(e.costPerThousandReachedUsd).toBe(15);
  });

  it("sums channels and de-duplicates repeated channels", () => {
    const e = estimateCampaign(["email", "instagram", "push", "push"]);
    expect(e.channels).toHaveLength(3);
    expect(e.totalReach).toBe(5000 + 100_000 + 2400);
  });

  it("is deterministic and uses injected assumptions", () => {
    const e = estimateCampaign(["push"], {
      ...ESTIMATE_ASSUMPTIONS,
      pushOptIns: 1000,
      pushOpenRate: 0.1,
    });
    expect(e.totalReach).toBe(100);
  });

  it("returns null cost-per-thousand when reach is zero", () => {
    const e = estimateCampaign(["push"], { ...ESTIMATE_ASSUMPTIONS, pushOptIns: 0 });
    expect(e.costPerThousandReachedUsd).toBeNull();
  });

  it("labels the line as an illustrative estimate", () => {
    expect(formatEstimateLine(estimateCampaign(["email"]))).toMatch(
      /^Illustrative estimate: ~5,000 people/,
    );
  });
});
