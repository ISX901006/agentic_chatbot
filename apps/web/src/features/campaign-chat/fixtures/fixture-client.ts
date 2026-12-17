import type { ApiClient } from "@/lib/api-client";
import { fixtureRunDetail } from "./run-detail";

/** Phase-1 stand-in for the HTTP client, returning the final API shapes from a fixture. */
export const fixtureApiClient: ApiClient = {
  getInfo: async () => ({
    providerMode: "demo",
    model: null,
    retrieval: "bm25",
    persistence: "memory",
  }),
  listRuns: async () => [
    {
      id: fixtureRunDetail.run.id,
      goal: fixtureRunDetail.run.goal,
      status: fixtureRunDetail.run.status,
      createdAt: fixtureRunDetail.run.createdAt,
      providerMode: "demo",
    },
  ],
  getRun: async () => fixtureRunDetail,
  editVariant: async () => fixtureRunDetail,
  refineRun: async () => ({
    ...fixtureRunDetail,
    run: { ...fixtureRunDetail.run, status: "running" },
  }),
  createRun: async () => fixtureRunDetail,
  approveRun: async () => ({
    ...fixtureRunDetail,
    run: { ...fixtureRunDetail.run, status: "published" },
  }),
  rejectRun: async () => ({
    ...fixtureRunDetail,
    run: { ...fixtureRunDetail.run, status: "rejected" },
  }),
  cancelRun: async () => ({
    ...fixtureRunDetail,
    run: { ...fixtureRunDetail.run, status: "cancelled" },
  }),
};
