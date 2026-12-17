// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useReducer } from "react";
import { describe, expect, it, vi } from "vitest";
import { ChannelSelect } from "@/components/studio/ChannelSelect";
import { Composer } from "@/components/studio/Composer";
import {
  composerReducer,
  initialComposerState,
  type ComposerState,
} from "@/features/campaign-chat/composer-state";
import type { Channel } from "@/lib/contracts/campaign";

const trigger = () => screen.getByRole("button", { name: /channels · \d/i });

/** Composer wired to the real reducer, so the min-one rule is exercised end to end. */
function StatefulComposer({ onState }: { onState: (s: ComposerState) => void }) {
  const [state, dispatch] = useReducer(composerReducer, initialComposerState);
  onState(state);
  return (
    <Composer
      state={state}
      dispatch={dispatch}
      working={false}
      onSubmit={vi.fn()}
      onStop={vi.fn()}
    />
  );
}

describe("ChannelSelect", () => {
  it("summarises the count and opens a checkbox list for the three channels", async () => {
    render(
      <ChannelSelect value={["email", "instagram", "push"]} disabled={false} onToggle={vi.fn()} />,
    );
    expect(trigger()).toHaveTextContent("Channels · 3");
    expect(trigger()).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(trigger());
    expect(trigger()).toHaveAttribute("aria-expanded", "true");
    const group = screen.getByRole("group", { name: "Channels" });
    const boxes = within(group).getAllByRole("checkbox");
    expect(boxes.map((b) => b.parentElement?.textContent)).toEqual([
      "Email",
      "Instagram",
      "Push notification",
    ]);
    expect(boxes.every((b) => (b as HTMLInputElement).checked)).toBe(true);
  });

  it("is keyboard operable: Enter opens, focus moves in, Escape closes and refocuses", async () => {
    const onToggle = vi.fn();
    render(<ChannelSelect value={["email", "push"]} disabled={false} onToggle={onToggle} />);
    trigger().focus();
    await userEvent.keyboard("{Enter}");
    expect(screen.getByRole("checkbox", { name: "Email" })).toHaveFocus();
    await userEvent.keyboard(" ");
    expect(onToggle).toHaveBeenCalledWith<[Channel]>("email");
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("group", { name: "Channels" })).not.toBeInTheDocument();
    expect(trigger()).toHaveFocus();
  });

  it("locks the last selected channel so it cannot be unchecked", async () => {
    const onToggle = vi.fn();
    render(<ChannelSelect value={["push"]} disabled={false} onToggle={onToggle} />);
    await userEvent.click(trigger());
    const push = screen.getByRole("checkbox", { name: /push notification/i });
    expect(push).toBeChecked();
    expect(push).toBeDisabled();
    await userEvent.click(push);
    expect(onToggle).not.toHaveBeenCalled();
    expect(screen.getByText("At least one channel is required.")).toBeInTheDocument();
  });

  it("enforces at least one channel through the composer and keeps the payload shape", async () => {
    let latest = initialComposerState;
    render(<StatefulComposer onState={(s) => (latest = s)} />);
    await userEvent.click(trigger());
    await userEvent.click(screen.getByRole("checkbox", { name: "Email" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "Instagram" }));
    expect(latest.controls.channels).toEqual(["push"]);
    expect(trigger()).toHaveTextContent("Channels · 1");
    expect(screen.getByRole("checkbox", { name: /push notification/i })).toBeDisabled();
  });

  it("closes when focus or a click leaves it, and is disabled while working", async () => {
    const { rerender } = render(
      <>
        <ChannelSelect value={["email"]} disabled={false} onToggle={vi.fn()} />
        <button type="button">outside</button>
      </>,
    );
    await userEvent.click(trigger());
    await userEvent.click(screen.getByRole("button", { name: "outside" }));
    expect(screen.queryByRole("group", { name: "Channels" })).not.toBeInTheDocument();
    rerender(<ChannelSelect value={["email"]} disabled onToggle={vi.fn()} />);
    expect(trigger()).toBeDisabled();
  });
});
