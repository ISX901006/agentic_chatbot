import { describe, expect, it } from "vitest";
import {
  composerReducer,
  EXAMPLE_BRIEFS,
  initialComposerState,
  validateComposer,
} from "@/features/campaign-chat/composer-state";
import { BRIEF_MAX_CHARS } from "@/lib/contracts/campaign";

describe("composerReducer (ViewModel state transitions)", () => {
  it("toggles channels on and off", () => {
    const off = composerReducer(initialComposerState, { type: "toggleChannel", channel: "push" });
    expect(off.controls.channels).not.toContain("push");
    const on = composerReducer(off, { type: "toggleChannel", channel: "push" });
    expect(on.controls.channels).toContain("push");
  });

  it("caps the brief at the shared max length", () => {
    const s = composerReducer(initialComposerState, {
      type: "setBrief",
      brief: "x".repeat(BRIEF_MAX_CHARS + 50),
    });
    expect(s.brief).toHaveLength(BRIEF_MAX_CHARS);
  });

  it("clears the error when the user edits the brief", () => {
    const withError = composerReducer(initialComposerState, { type: "setError", error: "bad" });
    expect(composerReducer(withError, { type: "setBrief", brief: "hello" }).error).toBeNull();
  });

  it("applies an example brief with its controls", () => {
    const ex = EXAMPLE_BRIEFS[1];
    const s = composerReducer(initialComposerState, {
      type: "applyExample",
      brief: ex.brief,
      controls: ex.controls,
    });
    expect(s.brief).toBe(ex.brief);
    expect(s.controls).toEqual(ex.controls);
  });

  it("reset clears the brief but keeps the chosen controls", () => {
    let s = composerReducer(initialComposerState, { type: "setTone", tone: "energetic" });
    s = composerReducer(s, { type: "setBrief", brief: "something long enough to send" });
    s = composerReducer(s, { type: "reset" });
    expect(s.brief).toBe("");
    expect(s.controls.tone).toBe("energetic");
  });
});

describe("validateComposer", () => {
  it("rejects a too-short brief", () => {
    const r = validateComposer({ ...initialComposerState, brief: "short" });
    expect(r.ok).toBe(false);
  });

  it("rejects when no channel is selected", () => {
    const r = validateComposer({
      ...initialComposerState,
      brief: EXAMPLE_BRIEFS[0].brief,
      controls: { ...initialComposerState.controls, channels: [] },
    });
    expect(r).toEqual({ ok: false, error: "Pick at least one channel" });
  });

  it("accepts and trims a valid brief", () => {
    const r = validateComposer({
      ...initialComposerState,
      brief: `  ${EXAMPLE_BRIEFS[0].brief}  `,
    });
    expect(r.ok && r.input.goal).toBe(EXAMPLE_BRIEFS[0].brief);
  });
});
