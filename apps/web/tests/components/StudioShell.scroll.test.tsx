// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { isValidElement, type ReactElement } from "react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import RootLayout from "@/app/layout";
import { StudioShell } from "@/components/studio/StudioShell";
import { ApiClientProvider } from "@/features/api-context";
import { fixtureRunDetail } from "@/features/campaign-chat/fixtures/run-detail";
import type { ApiClient } from "@/lib/api-client";

/**
 * Scroll structure: jsdom has no layout engine, so these tests pin the class
 * contract that makes only the message list and the conversation list scroll.
 * The real scrolling behaviour is checked in a browser (see the PR notes).
 */
const client: ApiClient = {
  getInfo: vi.fn(async () => ({
    providerMode: "demo" as const,
    model: null,
    retrieval: "bm25" as const,
    persistence: "memory" as const,
  })),
  listRuns: vi.fn(async () => []),
  getRun: vi.fn(async () => fixtureRunDetail),
  createRun: vi.fn(async () => fixtureRunDetail),
  approveRun: vi.fn(async () => fixtureRunDetail),
  rejectRun: vi.fn(async () => fixtureRunDetail),
  cancelRun: vi.fn(async () => fixtureRunDetail),
  editVariant: vi.fn(async () => fixtureRunDetail),
  refineRun: vi.fn(async () => fixtureRunDetail),
};

beforeAll(() => {
  // jsdom implements no layout, so Element.scrollTo (used by auto-scroll) is missing.
  Element.prototype.scrollTo = vi.fn();
});

function renderShell() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ApiClientProvider client={client}>
        <StudioShell />
      </ApiClientProvider>
    </QueryClientProvider>,
  );
}

const classesOf = (el: Element) => el.className.split(/\s+/);

describe("StudioShell scroll containers", () => {
  it("locks the shell to the viewport", () => {
    renderShell();
    expect(classesOf(screen.getByTestId("app-shell"))).toEqual(
      expect.arrayContaining(["flex", "h-dvh", "overflow-hidden"]),
    );
  });

  it("makes the message list the scroll region and lets it shrink", () => {
    renderShell();
    const list = screen.getByTestId("message-list");
    expect(list).toBe(screen.getByRole("main"));
    expect(classesOf(list)).toEqual(
      expect.arrayContaining(["min-h-0", "flex-1", "overflow-y-auto", "overscroll-contain"]),
    );
    expect(classesOf(list.parentElement!)).toEqual(expect.arrayContaining(["min-h-0", "flex-col"]));
  });

  it("pins the composer below the message list without scrolling it", () => {
    renderShell();
    const dock = screen.getByTestId("composer-dock");
    expect(dock).toContainElement(screen.getByRole("form", { name: /campaign brief/i }));
    expect(classesOf(dock)).toContain("shrink-0");
    expect(dock.previousElementSibling).toBe(screen.getByTestId("message-list"));
  });

  it("scrolls only the message list and the conversation list", () => {
    const { container } = renderShell();
    const scrollers = Array.from(container.querySelectorAll(".overflow-y-auto, .overflow-auto"));
    expect(scrollers.map((el) => el.getAttribute("data-testid")).sort()).toEqual([
      "conversation-scroll",
      "message-list",
    ]);
    for (const el of scrollers) expect(classesOf(el)).toContain("overscroll-contain");
  });
});

describe("RootLayout", () => {
  it("never lets the document itself scroll", () => {
    const html = RootLayout({ children: null }) as ReactElement<{
      className: string;
      children: ReactElement<{ className: string }>;
    }>;
    expect(html.props.className.split(" ")).toEqual(
      expect.arrayContaining(["h-full", "overflow-hidden", "overscroll-none"]),
    );
    const body = html.props.children;
    expect(isValidElement(body)).toBe(true);
    expect(body.props.className.split(" ")).toEqual(
      expect.arrayContaining(["h-dvh", "overflow-hidden", "overscroll-none"]),
    );
  });
});
