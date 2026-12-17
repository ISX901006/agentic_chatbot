import { describe, expect, it } from "vitest";
import { buildStreamItems, latestVariants, liveStatusText } from "@/features/campaign-chat/stream";
import { fixtureRunDetail } from "@/features/campaign-chat/fixtures/run-detail";
import type { RunDetail } from "@/lib/contracts/run";

const withStatus = (status: RunDetail["run"]["status"]): RunDetail => ({
  ...fixtureRunDetail,
  run: { ...fixtureRunDetail.run, status },
});

describe("buildStreamItems", () => {
  it("orders brief, steps, variants then approval while awaiting approval", () => {
    const kinds = buildStreamItems(fixtureRunDetail).map((i) => i.kind);
    expect(kinds[0]).toBe("brief");
    expect(kinds.slice(-2)).toEqual(["variants", "approval"]);
  });

  it("allows approval only when every latest variant passed", () => {
    const failing: RunDetail = {
      ...fixtureRunDetail,
      variants: fixtureRunDetail.variants.map((v) => ({ ...v, status: "failed" })),
    };
    const item = buildStreamItems(failing).find((i) => i.kind === "approval");
    expect(item && item.kind === "approval" && item.canApprove).toBe(false);
  });

  it("a failing reviewer edit (newest version) blocks approval; editing stays open", () => {
    const push = fixtureRunDetail.variants.find((v) => v.channel === "push")!;
    const edited: RunDetail = {
      ...fixtureRunDetail,
      variants: [
        ...fixtureRunDetail.variants,
        { ...push, id: "edit-1", revision: push.revision + 1, status: "failed", editedBy: "r" },
      ],
    };
    const items = buildStreamItems(edited);
    const variants = items.find((i) => i.kind === "variants");
    expect(
      variants && variants.kind === "variants" && variants.variants.map((v) => v.id),
    ).toContain("edit-1");
    expect(variants && variants.kind === "variants" && variants.editable).toBe(true);
    const approval = items.find((i) => i.kind === "approval");
    expect(approval && approval.kind === "approval" && approval.canApprove).toBe(false);
  });

  it("variants are read-only once a decision is made", () => {
    const item = buildStreamItems(withStatus("published")).find((i) => i.kind === "variants");
    expect(item && item.kind === "variants" && item.editable).toBe(false);
  });

  it("blocks approval when escalated", () => {
    const item = buildStreamItems(withStatus("escalated")).find((i) => i.kind === "approval");
    expect(item && item.kind === "approval" && item.canApprove).toBe(false);
  });

  it("shows a summary instead of the approval panel after a decision", () => {
    const kinds = buildStreamItems(withStatus("published")).map((i) => i.kind);
    expect(kinds).toContain("summary");
    expect(kinds).not.toContain("approval");
  });
});

describe("latestVariants", () => {
  it("keeps only the highest revision per channel", () => {
    const v = fixtureRunDetail.variants[0];
    const result = latestVariants([{ ...v, revision: 1, id: "old" }, v]);
    expect(result.map((x) => x.id)).toEqual([v.id]);
  });
});

describe("liveStatusText", () => {
  it("announces the running agent for screen readers", () => {
    const running: RunDetail = {
      ...fixtureRunDetail,
      steps: [{ ...fixtureRunDetail.steps[0], status: "running" }],
    };
    expect(liveStatusText(running)).toContain("Planner is working");
  });
  it("announces failures with the error", () => {
    const failed: RunDetail = {
      ...withStatus("failed"),
      run: { ...withStatus("failed").run, error: "boom" },
    };
    expect(liveStatusText(failed)).toContain("boom");
  });
});
