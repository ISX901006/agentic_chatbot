"use client";

import { Send, Square } from "lucide-react";
import {
  AUDIENCE_LABELS,
  AUDIENCES,
  CHANNEL_LABELS,
  CHANNELS,
  TONE_LABELS,
  TONES,
} from "@/lib/contracts/campaign";
import type { ComposerAction, ComposerState } from "@/features/campaign-chat/composer-state";
import { briefCounter, EXAMPLE_BRIEFS } from "@/features/campaign-chat/composer-state";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

export interface ComposerProps {
  state: ComposerState;
  dispatch: (a: ComposerAction) => void;
  working: boolean;
  onSubmit: () => void;
  onStop: () => void;
}

/** Brief composer: textarea, quick controls, example chips, send/stop. */
export function Composer({ state, dispatch, working, onSubmit, onStop }: ComposerProps) {
  const counter = briefCounter(state.brief);
  return (
    <form
      aria-label="Campaign brief"
      className="flex flex-col gap-2 rounded-lg border border-border bg-background p-3 shadow-xs"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      <ExampleChips dispatch={dispatch} disabled={working} />
      <Label htmlFor="brief" className="sr-only">
        Campaign goal
      </Label>
      <Textarea
        id="brief"
        rows={3}
        placeholder="Describe the campaign goal, audience, season and tone. Do not include personal data."
        value={state.brief}
        onChange={(e) => dispatch({ type: "setBrief", brief: e.target.value })}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) onSubmit();
        }}
        disabled={working}
        aria-invalid={state.error ? true : undefined}
        aria-describedby="brief-help"
      />
      <QuickControls state={state} dispatch={dispatch} disabled={working} />
      <div className="flex items-center gap-2">
        <p
          id="brief-help"
          className={cn("text-xs", state.error ? "text-danger" : "text-muted-foreground")}
          role={state.error ? "alert" : undefined}
        >
          {state.error ?? `${counter.length}/${counter.max} characters · Ctrl/Cmd+Enter to send`}
        </p>
        {working ? (
          <Button type="button" variant="outline" className="ml-auto" onClick={onStop}>
            <Square aria-hidden /> Stop
          </Button>
        ) : (
          <Button type="submit" className="ml-auto">
            <Send aria-hidden /> Send brief
          </Button>
        )}
      </div>
    </form>
  );
}

function ExampleChips({
  dispatch,
  disabled,
}: {
  dispatch: ComposerProps["dispatch"];
  disabled: boolean;
}) {
  return (
    <div className="flex flex-wrap gap-1" role="group" aria-label="Example briefs">
      {EXAMPLE_BRIEFS.map((ex) => (
        <Button
          key={ex.label}
          type="button"
          size="sm"
          variant="soft"
          disabled={disabled}
          onClick={() => dispatch({ type: "applyExample", brief: ex.brief, controls: ex.controls })}
        >
          {ex.label}
        </Button>
      ))}
    </div>
  );
}

function QuickControls({
  state,
  dispatch,
  disabled,
}: {
  state: ComposerState;
  dispatch: ComposerProps["dispatch"];
  disabled: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <div role="group" aria-label="Channels" className="flex gap-1">
        {CHANNELS.map((c) => {
          const on = state.controls.channels.includes(c);
          return (
            <Button
              key={c}
              type="button"
              size="sm"
              variant={on ? "soft" : "outline"}
              aria-pressed={on}
              disabled={disabled}
              onClick={() => dispatch({ type: "toggleChannel", channel: c })}
            >
              {CHANNEL_LABELS[c]}
            </Button>
          );
        })}
      </div>
      <Label className="flex items-center gap-1">
        Audience
        <NativeSelect
          value={state.controls.audience}
          disabled={disabled}
          onChange={(e) =>
            dispatch({
              type: "setAudience",
              audience: e.target.value as ComposerState["controls"]["audience"],
            })
          }
        >
          {AUDIENCES.map((a) => (
            <option key={a} value={a}>
              {AUDIENCE_LABELS[a]}
            </option>
          ))}
        </NativeSelect>
      </Label>
      <Label className="flex items-center gap-1">
        Tone
        <NativeSelect
          value={state.controls.tone}
          disabled={disabled}
          onChange={(e) =>
            dispatch({ type: "setTone", tone: e.target.value as ComposerState["controls"]["tone"] })
          }
        >
          {TONES.map((t) => (
            <option key={t} value={t}>
              {TONE_LABELS[t]}
            </option>
          ))}
        </NativeSelect>
      </Label>
    </div>
  );
}
