import { describe, expect, it } from "vitest";
import type { LlmProvider } from "@/server/providers/llm";
import { createMockProvider } from "@/server/providers/mock/mock-provider";
import { latestByChannel } from "@/domain/variants";
import { DEMO_BRIEF, makeStack, runToGate } from "./helpers";

const stepNames = (steps: { name: string; attempt: number; status: string }[]) =>
  steps.map((s) => `${s.name}#${s.attempt}:${s.status}`);

describe("Orchestrator end-to-end (Demo Mode)", () => {
  it("runs plan -> research -> draft/guard -> revision -> estimate -> awaiting approval", async () => {
    const detail = await runToGate(makeStack());
    expect(detail.run.status).toBe("awaiting_approval");
    expect(stepNames(detail.steps)).toEqual([
      "plan#1:succeeded",
      "research#1:succeeded",
      "draft#1:succeeded",
      "guard#1:failed",
      "draft#2:succeeded",
      "guard#2:succeeded",
      "estimate#1:succeeded",
      "approval#1:waiting",
    ]);
    const latest = latestByChannel(detail.variants);
    expect(latest.map((v) => v.channel).sort()).toEqual(["email", "instagram", "push"]);
    expect(latest.every((v) => v.status === "passed" && v.judge !== null)).toBe(true);
  });

  it("the Guardian catches the seeded superlative and only the failing channel is revised", async () => {
    const detail = await runToGate(makeStack());
    const first = detail.variants.filter((v) => v.revision === 1);
    const flagged = first.find((v) => v.channel === "instagram");
    expect(flagged?.status).toBe("failed");
    expect(flagged?.violations.map((v) => v.rule)).toContain("unsupported-superlative");
    expect(detail.variants.filter((v) => v.revision === 2).map((v) => v.channel)).toEqual([
      "instagram",
    ]);
  });

  it("every cited chunk in the final variants is in the run's evidence pack", async () => {
    const detail = await runToGate(makeStack());
    const ids = new Set(detail.evidence?.citations.map((c) => c.chunkId));
    for (const v of latestByChannel(detail.variants))
      for (const c of v.claims) for (const id of c.citations) expect(ids.has(id)).toBe(true);
    expect(detail.evidence?.retrievalMode).toBe("bm25");
  });
});

describe("Orchestrator failure paths", () => {
  it("terminates the revision loop after max revisions and escalates to a human", async () => {
    // A copywriter that always claims 30 hours: hard failure on every attempt.
    const stack = makeStack({
      mock: {
        override: (req) =>
          req.task === "draft"
            ? {
                variants: [
                  {
                    copy: {
                      channel: "push",
                      title: "t",
                      body: "Up to 30 hours of music.",
                      cta: "Go",
                    },
                    claims: [{ text: "Up to 30 hours", citations: ["airpods5-specs#battery"] }],
                  },
                ],
              }
            : undefined,
      },
    });
    const detail = await runToGate(stack, {
      ...DEMO_BRIEF,
      controls: { ...DEMO_BRIEF.controls, channels: ["push"] },
    });
    expect(detail.run.status).toBe("escalated");
    expect(detail.steps.filter((s) => s.name === "draft")).toHaveLength(3);
    expect(detail.run.revisionCount).toBe(2);
    expect(detail.audit.map((a) => a.action)).toContain("run.escalated");
  });

  it("fails visibly (no fake copy) when the copywriter output is invalid after one repair", async () => {
    const stack = makeStack({
      mock: { override: (req) => (req.task === "draft" ? { nonsense: true } : undefined) },
    });
    const detail = await runToGate(stack);
    expect(detail.run.status).toBe("failed");
    expect(detail.run.error).toMatch(/after one repair retry/);
    expect(detail.variants).toHaveLength(0);
  });

  it("marks a timed-out step as failed with a timeout error", async () => {
    const hang: LlmProvider = {
      mode: "demo",
      model: "hang",
      generateJson: () => new Promise(() => undefined),
    };
    const detail = await runToGate(makeStack({ llm: hang, stepTimeoutMs: 50 }));
    expect(detail.run.status).toBe("failed");
    expect(detail.steps[0].error).toMatch(/timed out/);
  });

  it("stops a running run when cancelled", async () => {
    const stack = makeStack({ llm: createMockProvider({ latencyMs: 30 }) });
    const { detail, execute } = await stack.service.create(DEMO_BRIEF);
    const running = execute();
    await new Promise((r) => setTimeout(r, 40));
    await stack.service.cancel(detail.run.id);
    await running;
    const after = await stack.service.get(detail.run.id);
    expect(after.run.status).toBe("cancelled");
    expect(after.steps.some((s) => s.name === "estimate")).toBe(false);
  });
});

describe("Human approval gate", () => {
  it("approve issues a token, publishes via the registry and audits the decision", async () => {
    const stack = makeStack();
    const detail = await runToGate(stack);
    const published = await stack.service.approve(detail.run.id);
    expect(published.run.status).toBe("published");
    expect(published.approval?.decision).toBe("approved");
    expect(published.approval).not.toHaveProperty("token");
    expect(published.audit.map((a) => a.action)).toEqual(
      expect.arrayContaining(["approval.approved", "tool.publishCampaign"]),
    );
    const record = await stack.repo.get(detail.run.id);
    expect(record?.tokenConsumed).toBe(true);
    await expect(
      stack.service.verifyApproval(detail.run.id, record!.approval!.token!),
    ).resolves.toBe(false);
  });

  it("reject records the reason and actor; approval is then impossible", async () => {
    const stack = makeStack();
    const detail = await runToGate(stack);
    const rejected = await stack.service.reject(detail.run.id, "Tone is too casual for CNY");
    expect(rejected.run.status).toBe("rejected");
    expect(rejected.approval).toMatchObject({
      decision: "rejected",
      reason: "Tone is too casual for CNY",
      actor: "reviewer (demo session)",
    });
    await expect(stack.service.approve(detail.run.id)).rejects.toThrow(/not allowed/);
  });

  it("an escalated run cannot be approved", async () => {
    const stack = makeStack({ maxRevisions: 0 });
    const detail = await runToGate(stack);
    expect(detail.run.status).toBe("escalated");
    await expect(stack.service.approve(detail.run.id)).rejects.toThrow(/not allowed/);
  });
});
