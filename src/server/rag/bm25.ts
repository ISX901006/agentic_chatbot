import { tokenize } from "./tokenize";

export interface Bm25Params {
  k1: number;
  b: number;
}

/** Classic Okapi BM25 over pre-tokenised documents. Pure and deterministic. */
export class Bm25Index {
  private readonly termFreqs: Map<string, number>[] = [];
  private readonly lengths: number[] = [];
  private readonly docFreq = new Map<string, number>();
  private readonly ids: string[] = [];
  private avgLength = 0;

  constructor(
    entries: { id: string; text: string }[],
    private readonly params: Bm25Params = { k1: 1.2, b: 0.75 },
  ) {
    for (const e of entries) this.add(e.id, tokenize(e.text));
    this.avgLength = this.lengths.reduce((a, b) => a + b, 0) / Math.max(1, this.lengths.length);
  }

  private add(id: string, tokens: string[]) {
    const tf = new Map<string, number>();
    for (const t of tokens) tf.set(t, (tf.get(t) ?? 0) + 1);
    for (const t of tf.keys()) this.docFreq.set(t, (this.docFreq.get(t) ?? 0) + 1);
    this.ids.push(id);
    this.termFreqs.push(tf);
    this.lengths.push(tokens.length);
  }

  private idf(term: string): number {
    const n = this.ids.length;
    const df = this.docFreq.get(term) ?? 0;
    return Math.log(1 + (n - df + 0.5) / (df + 0.5));
  }

  /** Returns scores > 0 only, sorted descending (ties broken by id for determinism). */
  search(query: string, allowed?: Set<string>): { id: string; score: number }[] {
    const terms = [...new Set(tokenize(query))];
    const { k1, b } = this.params;
    const out: { id: string; score: number }[] = [];
    this.ids.forEach((id, i) => {
      if (allowed && !allowed.has(id)) return;
      let score = 0;
      for (const t of terms) {
        const f = this.termFreqs[i].get(t) ?? 0;
        if (f === 0) continue;
        const norm = f + k1 * (1 - b + (b * this.lengths[i]) / this.avgLength);
        score += this.idf(t) * ((f * (k1 + 1)) / norm);
      }
      if (score > 0) out.push({ id, score });
    });
    return out.sort((x, y) => y.score - x.score || x.id.localeCompare(y.id));
  }
}
