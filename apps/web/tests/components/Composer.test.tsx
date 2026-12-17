// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Composer } from "@/components/studio/Composer";
import { RunSummary } from "@/components/studio/RunSummary";
import { initialComposerState } from "@/features/campaign-chat/composer-state";
import { fixtureRunDetail } from "@/features/campaign-chat/fixtures/run-detail";

const renderComposer = (working = false) => {
  const dispatch = vi.fn();
  render(
    <Composer
      state={initialComposerState}
      dispatch={dispatch}
      working={working}
      onSubmit={vi.fn()}
      onStop={vi.fn()}
    />,
  );
  return dispatch;
};

describe("Composer length dropdown", () => {
  it("offers exactly five targets with 150 words selected by default", () => {
    renderComposer();
    const select = screen.getByRole("combobox", { name: /length/i });
    const options = within(select).getAllByRole("option");
    expect(options.map((o) => o.textContent)).toEqual([
      "50 words",
      "100 words",
      "150 words (default)",
      "250 words",
      "400 words",
    ]);
    expect(select).toHaveValue("150");
    expect(select).toHaveAccessibleDescription(/push stays within 90 characters/i);
  });

  it("dispatches a typed numeric target, not the DOM string", async () => {
    const dispatch = renderComposer();
    await userEvent.selectOptions(screen.getByRole("combobox", { name: /length/i }), "250");
    expect(dispatch).toHaveBeenCalledWith({ type: "setWordTarget", wordTarget: 250 });
  });

  it("sits with the Audience and Tone selectors and is disabled while a run is working", () => {
    renderComposer(true);
    for (const name of [/audience/i, /tone/i, /length/i]) {
      expect(screen.getByRole("combobox", { name })).toBeDisabled();
    }
  });
});

describe("RunSummary length target", () => {
  it("shows the selected length with the push character rule", () => {
    const detail = {
      ...fixtureRunDetail,
      run: {
        ...fixtureRunDetail.run,
        status: "published" as const,
        controls: { ...fixtureRunDetail.run.controls, wordTarget: 400 as const },
      },
    };
    render(<RunSummary detail={detail} />);
    expect(screen.getByTestId("length-target")).toHaveTextContent(
      "Length target: 400 words (Email, Instagram) · Push ≤ 90 characters",
    );
  });
});
