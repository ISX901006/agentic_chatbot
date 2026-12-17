import type { Channel } from "./campaign";

/**
 * Planning assumptions for the deterministic Analyst. These are NOT measured
 * or retrieved data: they are illustrative inputs, shown verbatim in the UI.
 */
export interface EstimateAssumptions {
  emailListSize: number;
  emailOpenRate: number;
  instagramBudgetUsd: number;
  instagramCpmUsd: number;
  instagramFrequency: number;
  pushOptIns: number;
  pushOpenRate: number;
}

export const ESTIMATE_ASSUMPTIONS: Readonly<EstimateAssumptions> = {
  emailListSize: 20_000,
  emailOpenRate: 0.25,
  instagramBudgetUsd: 1_500,
  instagramCpmUsd: 6,
  instagramFrequency: 2.5,
  pushOptIns: 30_000,
  pushOpenRate: 0.08,
};

export interface ChannelEstimate {
  channel: Channel;
  reach: number;
  mediaCostUsd: number;
  formula: string;
}

export interface Estimate {
  label: "Illustrative estimate";
  channels: ChannelEstimate[];
  totalReach: number;
  totalMediaCostUsd: number;
  costPerThousandReachedUsd: number | null;
  assumptions: string[];
  caveat: string;
}

const fmt = (n: number) => n.toLocaleString("en-US");

function estimateChannel(channel: Channel, a: EstimateAssumptions): ChannelEstimate {
  switch (channel) {
    case "email":
      return {
        channel,
        reach: Math.round(a.emailListSize * a.emailOpenRate),
        mediaCostUsd: 0,
        formula: `${fmt(a.emailListSize)} subscribers x ${a.emailOpenRate * 100}% open rate`,
      };
    case "instagram": {
      const impressions = (a.instagramBudgetUsd / a.instagramCpmUsd) * 1000;
      return {
        channel,
        reach: Math.round(impressions / a.instagramFrequency),
        mediaCostUsd: a.instagramBudgetUsd,
        formula: `US$${fmt(a.instagramBudgetUsd)} / US$${a.instagramCpmUsd} CPM x 1000 / ${a.instagramFrequency} frequency`,
      };
    }
    case "push":
      return {
        channel,
        reach: Math.round(a.pushOptIns * a.pushOpenRate),
        mediaCostUsd: 0,
        formula: `${fmt(a.pushOptIns)} opted-in users x ${a.pushOpenRate * 100}% open rate`,
      };
  }
}

/** Pure, deterministic reach/budget estimate. Overlap between channels is not de-duplicated. */
export function estimateCampaign(
  channels: Channel[],
  assumptions: EstimateAssumptions = ESTIMATE_ASSUMPTIONS,
): Estimate {
  const unique = [...new Set(channels)];
  const rows = unique.map((c) => estimateChannel(c, assumptions));
  const totalReach = rows.reduce((sum, r) => sum + r.reach, 0);
  const totalMediaCostUsd = rows.reduce((sum, r) => sum + r.mediaCostUsd, 0);
  return {
    label: "Illustrative estimate",
    channels: rows,
    totalReach,
    totalMediaCostUsd,
    costPerThousandReachedUsd:
      totalReach > 0 ? Math.round((totalMediaCostUsd / totalReach) * 1000 * 100) / 100 : null,
    assumptions: rows.map((r) => `${r.channel}: ${r.formula}`),
    caveat:
      "Planning assumptions, not measured results. Audiences may overlap; reach is not de-duplicated.",
  };
}

export function formatEstimateLine(e: Estimate): string {
  const cpm = e.costPerThousandReachedUsd === null ? "n/a" : `US$${e.costPerThousandReachedUsd}`;
  return `${e.label}: ~${e.totalReach.toLocaleString("en-US")} people reached for US$${e.totalMediaCostUsd.toLocaleString("en-US")} media spend (${cpm} per 1,000 reached).`;
}
