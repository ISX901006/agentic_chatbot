"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { type Channel, CHANNEL_LABELS, CHANNELS } from "@/lib/contracts/campaign";
import { cn } from "@/lib/utils";

const SHORT_LABEL: Record<Channel, string> = {
  email: "Email",
  instagram: "Instagram",
  push: "Push",
};

export interface ChannelSelectProps {
  value: Channel[];
  disabled: boolean;
  onToggle: (channel: Channel) => void;
}

/**
 * Compact multi-select: a disclosure button ("Channels · 3") that opens a list
 * of native checkboxes. Native inputs give keyboard and screen-reader support;
 * Escape or focus leaving the control closes it. The last selected channel
 * cannot be unchecked (at least one channel is required).
 */
export function ChannelSelect({ value, disabled, onToggle }: ChannelSelectProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const hintId = useId();
  useDismiss(open, rootRef, () => setOpen(false));
  useEffect(() => {
    if (open) rootRef.current?.querySelector<HTMLInputElement>("input:not(:disabled)")?.focus();
  }, [open]);
  const names = value.map((c) => SHORT_LABEL[c]).join(", ");

  return (
    <div
      ref={rootRef}
      className="relative"
      onKeyDown={(e) => {
        if (e.key !== "Escape" || !open) return;
        e.stopPropagation();
        setOpen(false);
        buttonRef.current?.focus();
      }}
      onBlur={(e) => {
        // Close when keyboard focus moves to another control. A null target (a
        // click on the panel background or a locked option) is not "leaving".
        const next = e.relatedTarget as Node | null;
        if (next && !rootRef.current?.contains(next)) setOpen(false);
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls={panelId}
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        className="inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-background px-2 text-xs text-foreground disabled:opacity-50"
      >
        <span className="font-medium">Channels · {value.length}</span>
        <span className="sr-only">selected: {names}</span>
        <span aria-hidden className="hidden text-muted-foreground sm:inline">
          ({names})
        </span>
        <ChevronDown aria-hidden className="size-3" />
      </button>
      {open && (
        <fieldset
          id={panelId}
          aria-describedby={hintId}
          className="absolute bottom-full left-0 z-20 mb-1 flex w-56 flex-col gap-1 rounded-lg border border-border bg-background p-2 shadow-md"
        >
          <legend className="sr-only">Channels</legend>
          {CHANNELS.map((c) => (
            <ChannelOption
              key={c}
              channel={c}
              checked={value.includes(c)}
              locked={value.length === 1 && value.includes(c)}
              onToggle={onToggle}
            />
          ))}
          <p id={hintId} className="px-1 text-[11px] text-muted-foreground">
            At least one channel is required.
          </p>
        </fieldset>
      )}
    </div>
  );
}

function ChannelOption(props: {
  channel: Channel;
  checked: boolean;
  locked: boolean;
  onToggle: (c: Channel) => void;
}) {
  return (
    <label
      className={cn(
        "flex items-center gap-2 rounded-md px-1 py-1 text-xs",
        props.locked ? "text-muted-foreground" : "cursor-pointer hover:bg-muted",
      )}
    >
      <input
        type="checkbox"
        className="size-4 accent-[var(--accent)]"
        checked={props.checked}
        disabled={props.locked}
        onChange={() => props.onToggle(props.channel)}
      />
      {CHANNEL_LABELS[props.channel]}
      {props.locked && <span className="sr-only">(required: last selected channel)</span>}
    </label>
  );
}

/** Close the popover on a pointer press outside it. */
function useDismiss(open: boolean, ref: React.RefObject<HTMLElement | null>, close: () => void) {
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) close();
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open, ref, close]);
}
