import type { Variant } from "./run";

/** Newest revision per channel (a reviewer edit is a new revision): what a human
 * approves and what gets published. On a tie the later entry wins. */
export function latestByChannel(variants: Variant[]): Variant[] {
  const byChannel = new Map<string, Variant>();
  for (const v of variants) {
    const current = byChannel.get(v.channel);
    if (!current || v.revision >= current.revision) byChannel.set(v.channel, v);
  }
  return [...byChannel.values()];
}
