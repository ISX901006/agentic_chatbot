"use client";

import { Send, Square } from "lucide-react";
import {
  AUDIENCE_LABELS,
  AUDIENCES,
  CHANNEL_LABELS,
  CHANNELS,
  DEFAULT_WORD_TARGET,
  PUSH_MAX_CHARS,
  TONE_LABELS,
  TONES,
  WORD_TARGETS,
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
      <ControlSelect
        label="Audience"
        value={state.controls.audience}
        options={AUDIENCES}
        format={(a) => AUDIENCE_LABELS[a]}
        disabled={disabled}
        onChange={(audience) => dispatch({ type: "setAudience", audience })}
      />
      <ControlSelect
        label="Tone"
        value={state.controls.tone}
        options={TONES}
        format={(t) => TONE_LABELS[t]}
        disabled={disabled}
        onChange={(tone) => dispatch({ type: "setTone", tone })}
      />
      <ControlSelect
        label="Length"
        value={state.controls.wordTarget}
        options={WORD_TARGETS}
        format={(w) => `${w} words${w === DEFAULT_WORD_TARGET ? " (default)" : ""}`}
        description={`Word target for Email and Instagram. Push stays within ${PUSH_MAX_CHARS} characters.`}
        disabled={disabled}
        onChange={(wordTarget) => dispatch({ type: "setWordTarget", wordTarget })}
      />
    </div>
  );
}

interface ControlSelectProps<T extends string | number> {
  label: string;
  value: T;
  options: readonly T[];
  format: (option: T) => string;
  description?: string;
  disabled: boolean;
  onChange: (next: T) => void;
}

/** Labelled single-select. Maps the DOM string back to a typed option, so no casts. */
function ControlSelect<T extends string | number>(props: ControlSelectProps<T>) {
  const { label, value, options, format, description, disabled, onChange } = props;
  const descriptionId = description ? `${label.toLowerCase()}-help` : undefined;
  return (
    <Label className="flex items-center gap-1">
      {label}
      <NativeSelect
        value={String(value)}
        disabled={disabled}
        aria-describedby={descriptionId}
        title={description}
        onChange={(e) => {
          const next = options.find((o) => String(o) === e.target.value);
          if (next !== undefined) onChange(next);
        }}
      >
        {options.map((o) => (
          <option key={String(o)} value={String(o)}>
            {format(o)}
          </option>
        ))}
      </NativeSelect>
      {description && (
        <span id={descriptionId} className="sr-only">
          {description}
        </span>
      )}
    </Label>
  );
}
