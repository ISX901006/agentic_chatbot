"use client";

import { useQuery } from "@tanstack/react-query";
import { isActiveStatus } from "@/lib/contracts/campaign";
import { useApiClient } from "@/features/api-context";
import { queryKeys } from "./query-keys";

export const RUN_POLL_MS = 1000;
export const LIST_POLL_MS = 5000;

/** Read side of the chat ViewModel: info, run list, and the selected run (polled while active). */
export function useRunQueries(selectedRunId: string | null) {
  const api = useApiClient();
  const info = useQuery({
    queryKey: queryKeys.info,
    queryFn: () => api.getInfo(),
    staleTime: 60_000,
  });
  const runs = useQuery({
    queryKey: queryKeys.runs,
    queryFn: () => api.listRuns(),
    refetchInterval: LIST_POLL_MS,
  });
  const run = useQuery({
    queryKey: queryKeys.run(selectedRunId ?? "none"),
    queryFn: () => api.getRun(selectedRunId as string),
    enabled: selectedRunId !== null,
    retry: 1,
    refetchInterval: (q) => {
      const status = q.state.data?.run.status;
      return status && isActiveStatus(status) ? RUN_POLL_MS : false;
    },
  });
  return { info, runs, run };
}
