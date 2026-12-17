import { describe, expect, it } from "vitest";
import { z } from "zod";
import { ToolInputError, ToolPermissionError, ToolRegistry } from "@/server/tools/registry";
import { publishCampaignTool } from "@/server/tools/publish-tool";

const registry = (valid = "tok-ok") =>
  new ToolRegistry(async (_runId, token) => token === valid)
    .register(publishCampaignTool(() => new Date("2026-12-16T00:00:00Z")))
    .register({
      name: "echo",
      description: "read tool",
      permission: "read",
      inputSchema: z.object({ text: z.string().min(1) }),
      execute: async (i: { text: string }) => i.text,
      summarize: (o: string) => o,
    });

const publishInput = { runId: "run_abcdefgh", variantIds: ["var_1"], channels: ["push"] };

describe("ToolRegistry permission gate", () => {
  it("throws when publishing without an approval token", async () => {
    await expect(
      registry().invoke("publishCampaign", publishInput, { runId: "run_abcdefgh" }),
    ).rejects.toBeInstanceOf(ToolPermissionError);
  });

  it("throws when the approval token is not valid for the run", async () => {
    await expect(
      registry().invoke("publishCampaign", publishInput, {
        runId: "run_abcdefgh",
        approvalToken: "forged",
      }),
    ).rejects.toThrow(/rejected/);
  });

  it("publishes (simulated) with a verified token and records the call", async () => {
    const { output, record } = await registry().invoke<{ simulated: boolean }>(
      "publishCampaign",
      publishInput,
      { runId: "run_abcdefgh", approvalToken: "tok-ok" },
    );
    expect(output.simulated).toBe(true);
    expect(record.permission).toBe("write");
  });

  it("runs read tools automatically and validates their input", async () => {
    const r = registry();
    await expect(r.invoke("echo", { text: "hi" }, { runId: "x" })).resolves.toMatchObject({
      output: "hi",
    });
    await expect(r.invoke("echo", { text: "" }, { runId: "x" })).rejects.toBeInstanceOf(
      ToolInputError,
    );
  });

  it("never grants write tools to an agent scope", () => {
    expect(() => registry().scoped(["echo", "publishCampaign"])).toThrow(ToolPermissionError);
  });

  it("blocks tools outside an agent's allow-list", () => {
    const scoped = registry().scoped(["echo"]);
    expect(() =>
      scoped.invoke("publishCampaign", publishInput, { runId: "x", approvalToken: "tok-ok" }),
    ).toThrow(ToolPermissionError);
  });
});
