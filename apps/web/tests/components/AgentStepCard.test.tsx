// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { AgentStepCard } from "@/components/studio/AgentStepCard";
import { fixtureRunDetail } from "@/features/campaign-chat/fixtures/run-detail";
import type { RunStep } from "@/lib/contracts/run";

const base = fixtureRunDetail.steps[1];
const step = (over: Partial<RunStep>): RunStep => ({ ...base, ...over });

describe("AgentStepCard (tool-status card)", () => {
  it("shows a running state with an accessible status label and no duration", () => {
    render(
      <AgentStepCard step={step({ status: "running", durationMs: null, finishedAt: null })} />,
    );
    expect(screen.getByText("Status: In progress")).toBeInTheDocument();
    expect(screen.getByTestId("step-research")).toHaveAttribute("data-status", "running");
  });

  it("shows success with measured duration and tool calls with permission level", () => {
    render(<AgentStepCard step={step({ status: "succeeded", durationMs: 1500 })} />);
    expect(screen.getByText("Status: Done")).toBeInTheDocument();
    expect(screen.getByText("1.5 s")).toBeInTheDocument();
    expect(screen.getByText(/searchKnowledge \(read\)/)).toBeInTheDocument();
  });

  it("shows failure with the error message", () => {
    render(
      <AgentStepCard step={step({ status: "failed", error: "Schema invalid after repair" })} />,
    );
    expect(screen.getByText("Status: Failed")).toBeInTheDocument();
    expect(screen.getByText("Schema invalid after repair")).toBeInTheDocument();
  });

  it("expands citations with keyword and semantic scores", async () => {
    render(<AgentStepCard step={step({})} citations={fixtureRunDetail.evidence!.citations} />);
    await userEvent.click(screen.getByRole("button", { name: /1 retrieved source/i }));
    expect(screen.getByText(/Keyword \(BM25\): 4.21/)).toBeInTheDocument();
    expect(screen.getByText(/Semantic: 0.830/)).toBeInTheDocument();
  });

  it("labels revision attempts", () => {
    render(<AgentStepCard step={step({ name: "draft", attempt: 2 })} />);
    expect(screen.getByText("Revision 1")).toBeInTheDocument();
  });
});
