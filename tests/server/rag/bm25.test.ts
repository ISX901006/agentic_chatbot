import { describe, expect, it } from "vitest";
import { Bm25Index } from "@/server/rag/bm25";
import { tokenize } from "@/server/rag/tokenize";

const index = new Bm25Index([
  {
    id: "battery",
    text: "Battery life up to 5 hours with noise cancellation. Battery case charging.",
  },
  { id: "water", text: "IP57 sweat and water resistance. Not for swimming." },
  { id: "price", text: "Price US$129 and US$149 models." },
  { id: "generic", text: "General overview of the product and the case." },
]);

describe("tokenize", () => {
  it("lowercases, splits, drops stopwords and stems plurals", () => {
    expect(tokenize("The Battery of AirPods 5 is IP57!")).toEqual([
      "battery",
      "airpod",
      "5",
      "ip57",
    ]);
    expect(tokenize("announcements batteries class")).toEqual(["announcement", "battery", "class"]);
  });
});

describe("Bm25Index", () => {
  it("ranks the most relevant document first", () => {
    expect(index.search("battery hours")[0].id).toBe("battery");
    expect(index.search("swimming water")[0].id).toBe("water");
  });

  it("rewards repeated query terms (term frequency) at equal length", () => {
    const idx = new Bm25Index([
      { id: "once", text: "case charging wireless speaker" },
      { id: "twice", text: "case charging case speaker" },
    ]);
    expect(idx.search("case").map((x) => x.id)).toEqual(["twice", "once"]);
  });

  it("returns nothing for unknown terms", () => {
    expect(index.search("bluetooth headphones xyz")).toEqual([]);
  });

  it("respects an allow-list (metadata filter)", () => {
    const r = index.search("battery water", new Set(["water"]));
    expect(r.map((x) => x.id)).toEqual(["water"]);
  });

  it("rare terms outweigh common terms (IDF)", () => {
    const idx = new Bm25Index([
      { id: "a", text: "earbuds earbuds commute" },
      { id: "b", text: "earbuds translation" },
      { id: "c", text: "earbuds" },
    ]);
    expect(idx.search("earbuds translation")[0].id).toBe("b");
  });
});
