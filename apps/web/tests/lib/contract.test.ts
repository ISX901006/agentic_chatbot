import { describe, expect, it } from "vitest";
import awaiting from "../fixtures/run-awaiting.json";
import published from "../fixtures/run-published.json";
import list from "../fixtures/run-list.json";
import info from "../fixtures/info.json";
import notFound from "../fixtures/error-404.json";
import { apiErrorSchema, appInfoSchema, runDetailSchema, runListSchema } from "@/lib/contracts/run";

/**
 * Cross-language contract test: these fixtures are real responses produced by
 * the FastAPI backend (apps/api/scripts/export_contract_sample.py). If a backend
 * model changes shape, this fails before the UI breaks.
 */
describe("FastAPI responses satisfy the web Zod contracts", () => {
  it("parses a run awaiting approval with cited variants and evidence scores", () => {
    const run = runDetailSchema.parse(awaiting);
    expect(run.run.status).toBe("awaiting_approval");
    expect(run.evidence?.citations[0]).toHaveProperty("keywordScore");
    expect(run.variants.every((v) => v.claims.every((c) => c.citations.length > 0))).toBe(true);
    expect(run.steps.map((s) => s.name)).toContain("approval");
  });

  it("parses a published run with approval and publish tool call", () => {
    const run = runDetailSchema.parse(published);
    expect(run.run.status).toBe("published");
    expect(run.approval?.decision).toBe("approved");
    const publish = run.steps.find((s) => s.name === "publish");
    expect(publish?.toolCalls[0]?.permission).toBe("write");
  });

  it("parses list, info and error envelopes", () => {
    expect(runListSchema.parse(list).runs.length).toBeGreaterThan(0);
    expect(appInfoSchema.parse(info).providerMode).toBe("demo");
    expect(apiErrorSchema.parse(notFound).error.code).toBe("not_found");
  });
});
