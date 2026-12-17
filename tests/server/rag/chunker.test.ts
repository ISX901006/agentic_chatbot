import { describe, expect, it } from "vitest";
import { chunkDocument } from "@/server/rag/chunker";
import { loadKnowledgeDocs } from "@/server/rag/loader";
import type { KnowledgeDoc } from "@/server/rag/types";

const doc = (body: string): KnowledgeDoc => ({
  meta: {
    id: "test-doc",
    title: "Test",
    category: "product",
    source: "s",
    sourceUrl: "https://example.com",
    updatedAt: "2026-01-01",
  },
  body,
});

describe("chunkDocument", () => {
  it("splits on H2 headings with stable doc-id#slug IDs", () => {
    const chunks = chunkDocument(
      doc(
        "# Title\n\nIntro text.\n\n## Battery Life\n\nUp to 4 hours.\n\n## Price & Models\n\nUS$129.",
      ),
    );
    expect(chunks.map((c) => c.id)).toEqual([
      "test-doc#overview",
      "test-doc#battery-life",
      "test-doc#price-models",
    ]);
    expect(chunks[1].text).toBe("Up to 4 hours.");
    expect(chunks[1].title).toBe("Test — Battery Life");
  });

  it("drops the H1 and empty sections", () => {
    const chunks = chunkDocument(doc("# Only title\n\n## Empty\n\n## Real\n\nContent"));
    expect(chunks.map((c) => c.heading)).toEqual(["Real"]);
  });

  it("disambiguates duplicate headings deterministically", () => {
    const chunks = chunkDocument(doc("## Notes\n\nA\n\n## Notes\n\nB"));
    expect(chunks.map((c) => c.id)).toEqual(["test-doc#notes", "test-doc#notes-2"]);
  });

  it("splits oversized sections into parts under the token budget", () => {
    const para = "word ".repeat(100).trim();
    const chunks = chunkDocument(doc(`## Long\n\n${[para, para, para].join("\n\n")}`), 200);
    expect(chunks.length).toBe(3);
    expect(chunks.map((c) => c.id)).toEqual([
      "test-doc#long",
      "test-doc#long-2",
      "test-doc#long-3",
    ]);
    for (const c of chunks) expect(c.tokenEstimate).toBeLessThanOrEqual(200);
  });

  it("produces unique IDs across the real knowledge base, within 300-500 token target", () => {
    const chunks = loadKnowledgeDocs().flatMap((d) => chunkDocument(d));
    const ids = chunks.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(chunks.every((c) => c.tokenEstimate <= 500)).toBe(true);
    expect(ids).toContain("airpods5-specs#battery");
  });
});
