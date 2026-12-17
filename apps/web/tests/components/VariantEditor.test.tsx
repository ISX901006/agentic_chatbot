// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { VariantCard } from "@/components/studio/VariantCard";
import { fixtureRunDetail } from "@/features/campaign-chat/fixtures/run-detail";
import type { Variant } from "@/lib/contracts/run";

const push = fixtureRunDetail.variants.find((v) => v.channel === "push")!;
const email: Variant = {
  ...push,
  id: "email-1",
  channel: "email",
  copy: {
    channel: "email",
    subject: "A calmer commute",
    preheader: "Quiet when you want it",
    headline: "Make room for calm",
    body: "AirPods 5 pairs ANC with an open-fit design.",
    cta: "Explore AirPods 5",
  },
};

function setup(variant: Variant, onSave = vi.fn(async () => true), editable = true) {
  render(
    <VariantCard
      variant={variant}
      citations={[]}
      editable={editable}
      onSave={onSave}
      saving={false}
    />,
  );
  return onSave;
}

describe("VariantCard inline edit", () => {
  it("edits the email subject and body and saves the full copy", async () => {
    const onSave = setup(email);
    await userEvent.click(screen.getByRole("button", { name: /edit email copy/i }));
    const subject = screen.getByLabelText("Subject line");
    await userEvent.clear(subject);
    await userEvent.type(subject, "Your commute, quieter");
    const body = screen.getByLabelText("Email body");
    await userEvent.clear(body);
    await userEvent.type(body, "New body text.");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onSave).toHaveBeenCalledWith("email-1", {
      ...email.copy,
      subject: "Your commute, quieter",
      body: "New body text.",
    });
    expect(screen.queryByRole("form", { name: /edit email copy/i })).not.toBeInTheDocument();
  });

  it("cancel discards the draft and restores the preview without saving", async () => {
    const onSave = setup(push);
    await userEvent.click(screen.getByRole("button", { name: /edit push notification copy/i }));
    await userEvent.type(screen.getByLabelText("Push notification body"), " extra");
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.queryByLabelText("Push notification body")).not.toBeInTheDocument();
    if (push.copy.channel !== "push") throw new Error("fixture");
    expect(screen.getByText(push.copy.body)).toBeInTheDocument();
  });

  it("keeps the editor open when the server rejects the save", async () => {
    const onSave = setup(
      push,
      vi.fn(async () => false),
    );
    await userEvent.click(screen.getByRole("button", { name: /edit push notification copy/i }));
    await userEvent.type(screen.getByLabelText("Push notification body"), "!");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onSave).toHaveBeenCalledOnce();
    expect(screen.getByLabelText("Push notification body")).toBeInTheDocument();
  });

  it("blocks an empty edit before calling the server", async () => {
    const onSave = setup(push);
    await userEvent.click(screen.getByRole("button", { name: /edit push notification copy/i }));
    await userEvent.clear(screen.getByLabelText("Push notification body"));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent(/cannot be empty/i);
  });

  it("shows no Edit button outside the approval gate", () => {
    setup(push, vi.fn(), false);
    expect(screen.queryByRole("button", { name: /edit/i })).not.toBeInTheDocument();
  });

  it("marks reviewer-edited versions and shows their re-check violations", () => {
    setup({
      ...push,
      editedBy: "demo-reviewer (unauthenticated)",
      editedAt: "2026-12-17T10:00:00Z",
      status: "failed",
      complianceScore: 40,
      violations: [
        { rule: "battery_mismatch", severity: "hard", message: "30 hours is not a stated figure" },
      ],
    });
    expect(screen.getByText("Edited by reviewer")).toBeInTheDocument();
    expect(screen.queryByText(/AI-generated draft/)).not.toBeInTheDocument();
    expect(screen.getByText(/Compliance: failed/)).toBeInTheDocument();
    expect(screen.getByText(/battery_mismatch/)).toBeInTheDocument();
  });
});

describe("VariantCard frame", () => {
  it.each(["passed", "approved", "published", "failed"] as const)(
    "keeps a 2px near-black rounded border when %s",
    (status) => {
      render(<VariantCard variant={{ ...push, status }} citations={[]} />);
      const card = screen.getByTestId("variant-push");
      expect(card.className.split(" ")).toEqual(
        expect.arrayContaining(["border-2", "border-neutral-900", "rounded-xl"]),
      );
      expect(card.className).not.toMatch(/\bborder-border\b/);
    },
  );
});

describe("Human approval layer label", () => {
  it("reads 'pending' (not 'skipped') while awaiting approval", () => {
    render(<VariantCard variant={push} citations={[]} />);
    expect(screen.getByText("L5 Human approval: pending")).toBeInTheDocument();
    expect(screen.queryByText(/L5 Human approval: skipped/)).not.toBeInTheDocument();
  });
});
