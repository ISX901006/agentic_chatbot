import { describe, expect, it } from "vitest";
import { cosineSimilarity, reciprocalRankFusion } from "@/server/rag/fusion";
import { HybridRetriever } from "@/server/rag/hybrid-retriever";
import { createRetriever } from "@/server/rag";
import type { Chunk, Embedder } from "@/server/rag/types";

const chunk = (id: string, text: string, category: Chunk["category"] = "product"): Chunk => ({
  id,
  docId: id.split("#")[0],
  title: id,
  heading: id,
  category,
  sourceUrl: "https://example.com",
  text,
  tokenEstimate: 10,
});

const chunks = [
  chunk("d#battery", "battery hours charge"),
  chunk("d#commute", "quiet train ride noise"),
  chunk("p#policy", "battery claims policy", "policy"),
];
// Toy 2-D vectors: "commute" is semantically closest to the query vector.
const vectors = new Map([
  ["d#battery", [1, 0]],
  ["d#commute", [0, 1]],
  ["p#policy", [0.7, 0.7]],
]);
const embedder = (v: number[] | Error): Embedder => ({
  model: "toy",
  embed: async () => {
    if (v instanceof Error) throw v;
    return [v];
  },
});

describe("reciprocalRankFusion", () => {
  it("rewards items ranked well in both lists", () => {
    const fused = reciprocalRankFusion([
      ["a", "b", "c"],
      ["b", "c", "a"],
    ]);
    expect(fused[0].id).toBe("b");
    expect(fused[0].score).toBeCloseTo(1 / 62 + 1 / 61);
  });

  it("includes items present in only one list, ranked below shared ones", () => {
    const fused = reciprocalRankFusion([
      ["a", "x"],
      ["a", "y"],
    ]);
    expect(fused.map((f) => f.id)).toEqual(["a", "x", "y"]);
  });
});

describe("cosineSimilarity", () => {
  it("is 1 for identical direction, 0 for orthogonal, 0 for mismatched length", () => {
    expect(cosineSimilarity([1, 2], [2, 4])).toBeCloseTo(1);
    expect(cosineSimilarity([1, 0], [0, 1])).toBe(0);
    expect(cosineSimilarity([1], [1, 2])).toBe(0);
  });
});

describe("HybridRetriever", () => {
  it("fuses keyword and semantic rankings and returns both scores", async () => {
    const r = new HybridRetriever({ chunks, vectors, embedder: embedder([0.6, 0.8]) });
    const res = await r.search("battery");
    expect(res.mode).toBe("hybrid");
    const commute = res.results.find((x) => x.chunk.id === "d#commute");
    expect(commute?.keywordScore).toBe(0);
    expect(commute?.semanticScore).toBeCloseTo(0.8);
    // keyword: [battery, policy]; semantic: [policy, commute, battery] -> policy has the best fused rank.
    expect(res.results[0].chunk.id).toBe("p#policy");
  });

  it("falls back to BM25-only with a visible reason when embedding fails", async () => {
    const r = new HybridRetriever({ chunks, vectors, embedder: embedder(new Error("timeout")) });
    const res = await r.search("battery");
    expect(res.mode).toBe("bm25");
    expect(res.fallbackReason).toMatch(/timeout/);
    expect(res.results.every((x) => x.semanticScore === null)).toBe(true);
  });

  it("is BM25-only in Demo Mode (no embedder)", async () => {
    const res = await new HybridRetriever({ chunks, vectors, embedder: null }).search("battery");
    expect(res.mode).toBe("bm25");
    expect(res.fallbackReason).toMatch(/Demo Mode/);
  });

  it("applies the category filter before ranking", async () => {
    const res = await new HybridRetriever({ chunks, vectors, embedder: null }).search("battery", {
      categories: ["policy"],
    });
    expect(res.results.map((x) => x.chunk.id)).toEqual(["p#policy"]);
  });

  it("retrieves the battery spec chunk from the real knowledge base", async () => {
    const res = await createRetriever(null).search("AirPods 5 battery hours noise cancellation", {
      k: 3,
    });
    expect(res.results.map((x) => x.chunk.id)).toContain("airpods5-specs#battery");
  });
});
