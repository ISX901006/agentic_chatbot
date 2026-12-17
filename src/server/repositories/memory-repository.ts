import { isActiveStatus } from "@/domain/campaign";
import { RunNotFoundError, toSummary, type RunRecord, type RunRepository } from "./run-repository";

const MAX_RUNS = 200;

/**
 * Default repository: process memory, zero setup, demo-safe. Data resets on
 * restart/cold start (documented trade-off, ADR-005). Records are deep-cloned
 * on read/write so callers can never mutate stored state by accident.
 */
export class InMemoryRunRepository implements RunRepository {
  readonly kind = "memory" as const;
  private readonly records = new Map<string, RunRecord>();

  async create(record: RunRecord) {
    this.records.set(record.run.id, structuredClone(record));
    this.evict();
  }

  async get(id: string) {
    const r = this.records.get(id);
    return r ? structuredClone(r) : null;
  }

  async list(limit: number) {
    return [...this.records.values()]
      .sort((a, b) => b.run.createdAt.localeCompare(a.run.createdAt))
      .slice(0, limit)
      .map(toSummary);
  }

  async update(id: string, mutate: (r: RunRecord) => void) {
    const current = this.records.get(id);
    if (!current) throw new RunNotFoundError(id);
    const next = structuredClone(current);
    mutate(next);
    this.records.set(id, next);
    return structuredClone(next);
  }

  async countActive() {
    return [...this.records.values()].filter((r) => isActiveStatus(r.run.status)).length;
  }

  private evict() {
    if (this.records.size <= MAX_RUNS) return;
    const oldest = [...this.records.values()].sort((a, b) =>
      a.run.createdAt.localeCompare(b.run.createdAt),
    )[0];
    this.records.delete(oldest.run.id);
  }
}
