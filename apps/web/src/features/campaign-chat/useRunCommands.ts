"use client";

import { useRef } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { CreateRunInput } from "@/lib/contracts/campaign";
import type { ChannelCopy } from "@/lib/contracts/copy";
import type { RunDetail } from "@/lib/contracts/run";
import { useApiClient } from "@/features/api-context";
import { queryKeys } from "./query-keys";

/** Write side of the chat ViewModel. Commands only; rules live on the server. */
export function useRunCommands(onCreated: (detail: RunDetail) => void) {
  const api = useApiClient();
  const qc = useQueryClient();
  const abortRef = useRef<AbortController | null>(null);

  const store = (detail: RunDetail) => {
    qc.setQueryData(queryKeys.run(detail.run.id), detail);
    void qc.invalidateQueries({ queryKey: queryKeys.runs, exact: true });
  };

  const create = useMutation({
    mutationFn: (input: CreateRunInput) => {
      abortRef.current = new AbortController();
      return api.createRun(input, abortRef.current.signal);
    },
    onSuccess: (detail) => {
      store(detail);
      onCreated(detail);
    },
  });
  const approve = useMutation({ mutationFn: (id: string) => api.approveRun(id), onSuccess: store });
  const reject = useMutation({
    mutationFn: (v: { id: string; reason: string }) => api.rejectRun(v.id, v.reason),
    onSuccess: store,
  });
  const cancel = useMutation({ mutationFn: (id: string) => api.cancelRun(id), onSuccess: store });
  const refine = useMutation({
    mutationFn: (v: { id: string; instruction: string }) => api.refineRun(v.id, v.instruction),
    onSuccess: store,
  });
  const edit = useMutation({
    mutationFn: (v: { runId: string; variantId: string; copy: ChannelCopy }) =>
      api.editVariant(v.runId, v.variantId, v.copy),
    onSuccess: store,
  });

  /** Stop: abort the in-flight request client-side AND cancel the server run. */
  const stop = (runId: string | null) => {
    abortRef.current?.abort();
    if (runId) cancel.mutate(runId);
  };

  return { create, approve, reject, cancel, edit, refine, stop };
}
