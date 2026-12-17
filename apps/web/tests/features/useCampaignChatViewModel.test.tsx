// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import type { RunDetail } from "@/lib/contracts/run";
import { ApiClientProvider } from "@/features/api-context";
import { EXAMPLE_BRIEFS } from "@/features/campaign-chat/composer-state";
import { fixtureRunDetail } from "@/features/campaign-chat/fixtures/run-detail";
import { useCampaignChatViewModel } from "@/features/campaign-chat/useCampaignChatViewModel";
import type { ApiClient } from "@/lib/api-client";

const withStatus = (status: RunDetail["run"]["status"]): RunDetail => ({
  ...fixtureRunDetail,
  run: { ...fixtureRunDetail.run, status },
});

function fakeClient(over: Partial<ApiClient> = {}): ApiClient {
  return {
    getInfo: vi.fn(async () => ({
      providerMode: "demo" as const,
      model: null,
      retrieval: "bm25" as const,
      persistence: "memory" as const,
    })),
    listRuns: vi.fn(async () => []),
    getRun: vi.fn(async () => fixtureRunDetail),
    createRun: vi.fn(async () => withStatus("running")),
    approveRun: vi.fn(async () => withStatus("published")),
    rejectRun: vi.fn(async () => withStatus("rejected")),
    cancelRun: vi.fn(async () => withStatus("cancelled")),
    editVariant: vi.fn(async () => withStatus("awaiting_approval")),
    refineRun: vi.fn(async () => withStatus("running")),
    ...over,
  };
}

function setup(client: ApiClient) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>
      <ApiClientProvider client={client}>{children}</ApiClientProvider>
    </QueryClientProvider>
  );
  return renderHook(() => useCampaignChatViewModel(), { wrapper });
}

describe("useCampaignChatViewModel", () => {
  it("starts empty with no selected run", async () => {
    const { result } = setup(fakeClient());
    expect(result.current.selectedRunId).toBeNull();
    expect(result.current.streamItems).toEqual([]);
    await waitFor(() => expect(result.current.info?.providerMode).toBe("demo"));
  });

  it("does not call the API when the brief is invalid and surfaces the error", () => {
    const client = fakeClient();
    const { result } = setup(client);
    act(() => result.current.actions.submit());
    expect(client.createRun).not.toHaveBeenCalled();
    expect(result.current.composer.error).toMatch(/at least/);
  });

  it("submits a valid brief, selects the new run and resets the composer", async () => {
    const client = fakeClient({ getRun: vi.fn(async () => withStatus("running")) });
    const { result } = setup(client);
    const ex = EXAMPLE_BRIEFS[0];
    act(() =>
      result.current.dispatch({ type: "applyExample", brief: ex.brief, controls: ex.controls }),
    );
    act(() => result.current.actions.submit());
    await waitFor(() => expect(result.current.selectedRunId).toBe(fixtureRunDetail.run.id));
    expect(client.createRun).toHaveBeenCalledWith(
      { goal: ex.brief, controls: { ...ex.controls, wordTarget: 150 } },
      expect.any(AbortSignal),
    );
    expect(result.current.composer.brief).toBe("");
    expect(result.current.isWorking).toBe(true);
  });

  it("stop aborts the request and cancels the server run", async () => {
    const client = fakeClient();
    const { result } = setup(client);
    act(() => result.current.dispatch({ type: "setBrief", brief: EXAMPLE_BRIEFS[0].brief }));
    act(() => result.current.actions.submit());
    await waitFor(() => expect(result.current.selectedRunId).not.toBeNull());
    act(() => result.current.actions.stop());
    await waitFor(() => expect(client.cancelRun).toHaveBeenCalledWith(fixtureRunDetail.run.id));
    await waitFor(() => expect(result.current.detail?.run.status).toBe("cancelled"));
  });

  it("approve and reject call the API for the selected run and update the detail", async () => {
    const client = fakeClient();
    const { result } = setup(client);
    act(() => result.current.actions.selectRun(fixtureRunDetail.run.id));
    await waitFor(() => expect(result.current.detail?.run.status).toBe("awaiting_approval"));
    act(() => void result.current.actions.reject("Not on brand"));
    await waitFor(() => expect(result.current.detail?.run.status).toBe("rejected"));
    expect(client.rejectRun).toHaveBeenCalledWith(fixtureRunDetail.run.id, "Not on brand");
    act(() => void result.current.actions.approve());
    await waitFor(() => expect(client.approveRun).toHaveBeenCalledWith(fixtureRunDetail.run.id));
  });

  it("exposes API errors as a message for the view", async () => {
    const client = fakeClient({
      createRun: vi.fn(async () => Promise.reject(new Error("Too many requests"))),
    });
    const { result } = setup(client);
    act(() => result.current.dispatch({ type: "setBrief", brief: EXAMPLE_BRIEFS[0].brief }));
    act(() => result.current.actions.submit());
    await waitFor(() => expect(result.current.error).toBe("Too many requests"));
  });
});

describe("useCampaignChatViewModel: reviewer edits and refinement", () => {
  it("refine continues the same run and resumes polling while it redrafts", async () => {
    const getRun = vi
      .fn()
      .mockResolvedValueOnce(withStatus("awaiting_approval"))
      .mockResolvedValue(withStatus("awaiting_approval"));
    const client = fakeClient({ getRun });
    const { result } = setup(client);
    act(() => result.current.actions.selectRun(fixtureRunDetail.run.id));
    await waitFor(() => expect(result.current.detail?.run.status).toBe("awaiting_approval"));
    act(() => void result.current.actions.refine("Make the push warmer."));
    await waitFor(() =>
      expect(client.refineRun).toHaveBeenCalledWith(
        fixtureRunDetail.run.id,
        "Make the push warmer.",
      ),
    );
    await waitFor(() => expect(result.current.selectedRunId).toBe(fixtureRunDetail.run.id));
    await waitFor(() => expect(getRun.mock.calls.length).toBeGreaterThan(1)); // polled again
  });

  it("saves a reviewer edit and reports failure without throwing", async () => {
    const editVariant = vi
      .fn()
      .mockResolvedValueOnce(withStatus("escalated"))
      .mockRejectedValueOnce(new Error("Run is published"));
    const client = fakeClient({ editVariant });
    const { result } = setup(client);
    act(() => result.current.actions.selectRun(fixtureRunDetail.run.id));
    await waitFor(() => expect(result.current.detail).toBeDefined());
    const push = fixtureRunDetail.variants.find((v) => v.channel === "push")!;
    let ok: boolean | undefined;
    await act(async () => {
      ok = await result.current.actions.editVariant(push.id, push.copy);
    });
    expect(ok).toBe(true);
    expect(editVariant).toHaveBeenCalledWith(fixtureRunDetail.run.id, push.id, push.copy);
    await waitFor(() => expect(result.current.detail?.run.status).toBe("escalated"));
    await act(async () => {
      ok = await result.current.actions.editVariant(push.id, push.copy);
    });
    expect(ok).toBe(false);
    await waitFor(() => expect(result.current.error).toBe("Run is published"));
  });
});
