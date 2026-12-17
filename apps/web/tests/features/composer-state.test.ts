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

  it("never removes the last selected channel (at least one is required)", () => {
    let s = composerReducer(initialComposerState, { type: "toggleChannel", channel: "push" });
    s = composerReducer(s, { type: "toggleChannel", channel: "instagram" });
    expect(s.controls.channels).toEqual(["email"]);
    s = composerReducer(s, { type: "toggleChannel", channel: "email" });
    expect(s.controls.channels).toEqual(["email"]);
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
    expect(s.controls).toEqual({ ...ex.controls, wordTarget: 150 });
  });

  it("defaults the length target to 150 words and sets a new one", () => {
    expect(initialComposerState.controls.wordTarget).toBe(150);
    const s = composerReducer(initialComposerState, { type: "setWordTarget", wordTarget: 400 });
    expect(s.controls.wordTarget).toBe(400);
  });

  it("keeps the chosen length when an example brief is applied", () => {
    const s50 = composerReducer(initialComposerState, { type: "setWordTarget", wordTarget: 50 });
    const ex = EXAMPLE_BRIEFS[2];
    const s = composerReducer(s50, {
      type: "applyExample",
      brief: ex.brief,
      controls: ex.controls,
    });
    expect(s.controls.wordTarget).toBe(50);
    expect(s.controls.channels).toEqual(ex.controls.channels);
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

  it("sends the length target with the brief", () => {
    const s = composerReducer(
      { ...initialComposerState, brief: EXAMPLE_BRIEFS[0].brief },
      { type: "setWordTarget", wordTarget: 250 },
    );
    const r = validateComposer(s);
    expect(r.ok && r.input.controls.wordTarget).toBe(250);
  });

  it("rejects a length target outside the five options", () => {
    const r = validateComposer({
      ...initialComposerState,
      brief: EXAMPLE_BRIEFS[0].brief,
      controls: { ...initialComposerState.controls, wordTarget: 120 as never },
    });
    expect(r.ok).toBe(false);
  });
});
