// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ApprovalPanel, type ApprovalPanelProps } from "@/components/studio/ApprovalPanel";

const setup = (over: Partial<ApprovalPanelProps> = {}) => {
  const props: ApprovalPanelProps = {
    escalated: false,
    canApprove: true,
    busy: false,
    onApprove: vi.fn(),
    onReject: vi.fn(),
    onRefine: vi.fn(),
    onRegenerate: vi.fn(),
    ...over,
  };
  render(<ApprovalPanel {...props} />);
  return props;
};

describe("ApprovalPanel", () => {
  it("approves when allowed", async () => {
    const p = setup();
    await userEvent.click(screen.getByRole("button", { name: /approve and publish/i }));
    expect(p.onApprove).toHaveBeenCalledOnce();
  });

  it("disables approve when escalated and explains why", () => {
    setup({ escalated: true });
    expect(screen.getByRole("button", { name: /approve and publish/i })).toBeDisabled();
    expect(screen.getByText(/fail hard checks, so approval is blocked/i)).toBeInTheDocument();
  });

  it("disables approve when a variant failed checks", () => {
    setup({ canApprove: false });
    expect(screen.getByRole("button", { name: /approve and publish/i })).toBeDisabled();
  });

  it("requires a reason before rejecting", async () => {
    const p = setup();
    await userEvent.click(screen.getByRole("button", { name: /^reject$/i }));
    await userEvent.click(screen.getByRole("button", { name: /confirm rejection/i }));
    expect(screen.getByRole("alert")).toHaveTextContent(/give a reason/i);
    expect(p.onReject).not.toHaveBeenCalled();
    await userEvent.type(screen.getByLabelText(/reason for rejection/i), "Tone too casual");
    await userEvent.click(screen.getByRole("button", { name: /confirm rejection/i }));
    expect(p.onReject).toHaveBeenCalledWith("Tone too casual");
  });

  it("disables all decisions while a decision is in flight", () => {
    setup({ busy: true });
    expect(screen.getByRole("button", { name: /^reject$/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /regenerate/i })).toBeDisabled();
  });

  it("offers Refine while awaiting approval and sends a trimmed instruction", async () => {
    const p = setup();
    await userEvent.type(
      screen.getByLabelText(/refine: tell the copywriter/i),
      "  Make the push warmer.  ",
    );
    await userEvent.click(screen.getByRole("button", { name: /refine drafts/i }));
    expect(p.onRefine).toHaveBeenCalledWith("Make the push warmer.");
    expect(screen.getByLabelText(/refine: tell the copywriter/i)).toHaveValue("");
  });

  it("offers Refine when validation failed (escalated) and rejects a too-short instruction", async () => {
    const p = setup({ escalated: true, canApprove: false });
    await userEvent.type(screen.getByLabelText(/refine: tell the copywriter/i), "hi");
    await userEvent.click(screen.getByRole("button", { name: /refine drafts/i }));
    expect(p.onRefine).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent(/min 5 characters/i);
    expect(screen.getByRole("button", { name: /approve and publish/i })).toBeDisabled();
  });

  it("disables Refine while a decision is in flight", () => {
    setup({ busy: true });
    expect(screen.getByRole("button", { name: /refine drafts/i })).toBeDisabled();
  });
});
