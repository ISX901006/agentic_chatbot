import { describe, expect, it, vi } from "vitest";
import { ApiError, createApiClient, type FetchLike } from "@/lib/api-client";
import { fixtureRunDetail } from "@/features/campaign-chat/fixtures/run-detail";

const respond = (status: number, body: unknown): FetchLike =>
  vi.fn(
    async () =>
      new Response(JSON.stringify(body), {
        status,
        headers: { "content-type": "application/json" },
      }),
  );

describe("API client", () => {
  it("joins the base URL and validates a successful response", async () => {
    const fetchImpl = respond(200, fixtureRunDetail);
    const detail = await createApiClient("http://api.test/", fetchImpl).getRun("run_abc");
    expect(detail.run.id).toBe(fixtureRunDetail.run.id);
    expect(fetchImpl).toHaveBeenCalledWith(
      "http://api.test/api/runs/run_abc",
      expect.objectContaining({ cache: "no-store" }),
    );
  });

  it("maps the backend {error: {code, message}} shape to ApiError", async () => {
    const client = createApiClient(
      "http://api.test",
      respond(409, { error: { code: "invalid_state", message: "Run is published" } }),
    );
    await expect(client.approveRun("run_abc")).rejects.toMatchObject({
      name: "ApiError",
      status: 409,
      code: "invalid_state",
      message: "Run is published",
    });
  });

  it("gives a friendly message for 429 and 5xx without a JSON error body", async () => {
    await expect(
      createApiClient("http://x", respond(429, "nope")).listRuns(),
    ).rejects.toMatchObject({ code: "rate_limited" });
    await expect(createApiClient("http://x", respond(502, null)).listRuns()).rejects.toMatchObject({
      code: "server_error",
    });
  });

  it("reports a contract mismatch when the response shape is wrong", async () => {
    const client = createApiClient("http://x", respond(200, { run: { id: 1 } }));
    await expect(client.getRun("run_abc")).rejects.toMatchObject({ code: "contract" });
  });

  it("maps network failures (e.g. a sleeping backend) to a retryable message", async () => {
    const failing: FetchLike = vi.fn(async () => Promise.reject(new TypeError("fetch failed")));
    const err = await createApiClient("http://x", failing)
      .getInfo()
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).code).toBe("network");
  });

  it("rethrows aborts so Stop is not shown as an error", async () => {
    const aborting: FetchLike = vi.fn(async () =>
      Promise.reject(new DOMException("aborted", "AbortError")),
    );
    await expect(createApiClient("http://x", aborting).listRuns()).rejects.toMatchObject({
      name: "AbortError",
    });
  });
});

describe("API client: edit and refine requests", () => {
  it("sends a reviewer edit as PUT with the copy body", async () => {
    const fetchImpl = respond(200, fixtureRunDetail);
    const push = fixtureRunDetail.variants.find((v) => v.channel === "push")!;
    await createApiClient("http://api.test", fetchImpl).editVariant("run 1", "v/2", push.copy);
    expect(fetchImpl).toHaveBeenCalledWith(
      "http://api.test/api/runs/run%201/variants/v%2F2",
      expect.objectContaining({ method: "PUT", body: JSON.stringify({ copy: push.copy }) }),
    );
  });

  it("posts a refinement instruction to the same run", async () => {
    const fetchImpl = respond(200, fixtureRunDetail);
    await createApiClient("http://api.test", fetchImpl).refineRun("run_abc", " Warmer push ");
    expect(fetchImpl).toHaveBeenCalledWith(
      "http://api.test/api/runs/run_abc/refine",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ instruction: "Warmer push" }),
      }),
    );
  });
});
