"use client";

import { useCallback, useMemo, useReducer, useState } from "react";
import { isActiveStatus } from "@/lib/contracts/campaign";
import type { ChannelCopy } from "@/lib/contracts/copy";
import type { RunDetail } from "@/lib/contracts/run";
import { composerReducer, initialComposerState, validateComposer } from "./composer-state";
import { buildStreamItems, liveStatusText } from "./stream";
import { useRunCommands } from "./useRunCommands";
import { useRunQueries } from "./useRunQueries";

/**
 * MVVM ViewModel for the chat screen. Exposes state + commands to the View;
 * owns no business rules (validation = shared Zod schema, orchestration = server).
 */
export function useCampaignChatViewModel() {
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [composer, dispatch] = useReducer(composerReducer, initialComposerState);
  const queries = useRunQueries(selectedRunId);
  const commands = useRunCommands((d: RunDetail) => {
    setSelectedRunId(d.run.id);
    dispatch({ type: "reset" });
  });

  const detail = selectedRunId ? queries.run.data : undefined;
  const streamItems = useMemo(() => (detail ? buildStreamItems(detail) : []), [detail]);
  const isWorking =
    commands.create.isPending || (detail !== undefined && isActiveStatus(detail.run.status));

  const submit = useCallback(() => {
    const check = validateComposer(composer);
    if (!check.ok) return dispatch({ type: "setError", error: check.error });
    commands.create.mutate(check.input);
  }, [composer, commands.create]);

  const regenerate = useCallback(() => {
    if (detail) commands.create.mutate({ goal: detail.run.goal, controls: detail.run.controls });
  }, [detail, commands.create]);

  /** Save a reviewer edit; resolves true when the server stored and re-checked it. */
  const editVariant = useCallback(
    async (variantId: string, copy: ChannelCopy) => {
      if (!selectedRunId) return false;
      try {
        await commands.edit.mutateAsync({ runId: selectedRunId, variantId, copy });
        return true;
      } catch {
        return false; // surfaced through `error`
      }
    },
    [selectedRunId, commands.edit],
  );

  const mutationError =
    commands.refine.error ??
    commands.edit.error ??
    commands.create.error ??
    commands.approve.error ??
    commands.reject.error ??
    commands.cancel.error;

  return {
    info: queries.info.data,
    runs: queries.runs.data ?? [],
    runsLoading: queries.runs.isLoading,
    selectedRunId,
    detail,
    detailLoading: selectedRunId !== null && queries.run.isLoading,
    detailError: queries.run.error,
    streamItems,
    liveStatus: liveStatusText(detail),
    isWorking,
    composer,
    dispatch,
    error: mutationError ? mutationError.message : null,
    deciding: commands.approve.isPending || commands.reject.isPending || commands.refine.isPending,
    savingEdit: commands.edit.isPending,
    actions: {
      submit,
      regenerate,
      selectRun: (id: string) => setSelectedRunId(id),
      newCampaign: () => setSelectedRunId(null),
      stop: () => commands.stop(selectedRunId),
      approve: () => selectedRunId && commands.approve.mutate(selectedRunId),
      reject: (reason: string) =>
        selectedRunId && commands.reject.mutate({ id: selectedRunId, reason }),
      editVariant,
      refine: (instruction: string) =>
        selectedRunId && commands.refine.mutate({ id: selectedRunId, instruction }),
    },
  };
}

export type CampaignChatViewModel = ReturnType<typeof useCampaignChatViewModel>;
