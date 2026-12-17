import { estimateTokens, slugify } from "./tokenize";
import type { Chunk, KnowledgeDoc } from "./types";

export const MAX_CHUNK_TOKENS = 500;

interface Section {
  heading: string;
  lines: string[];
}

/** Split a markdown body into sections at H2 headings; text before the first H2 is "overview". */
function splitSections(body: string): Section[] {
  const sections: Section[] = [{ heading: "Overview", lines: [] }];
  for (const line of body.split("\n")) {
    const h2 = /^##\s+(.+?)\s*$/.exec(line);
    if (h2) sections.push({ heading: h2[1], lines: [] });
    else if (!/^#\s/.test(line)) sections[sections.length - 1].lines.push(line);
  }
  return sections
    .map((s) => ({ ...s, lines: [s.lines.join("\n").trim()] }))
    .filter((s) => s.lines[0].length > 0);
}

/** Pack paragraphs into parts of at most maxTokens (a single oversized paragraph stays whole). */
function packParagraphs(text: string, maxTokens: number): string[] {
  const parts: string[] = [];
  let current = "";
  for (const para of text.split(/\n{2,}/)) {
    const candidate = current ? `${current}\n\n${para}` : para;
    if (current && estimateTokens(candidate) > maxTokens) {
      parts.push(current);
      current = para;
    } else current = candidate;
  }
  if (current) parts.push(current);
  return parts;
}

/**
 * Heading-based chunker. IDs are stable (`doc-id#heading-slug`, with `-2`, `-3`
 * suffixes only when a long section is split) so citations survive re-ingestion.
 */
export function chunkDocument(doc: KnowledgeDoc, maxTokens = MAX_CHUNK_TOKENS): Chunk[] {
  const seen = new Map<string, number>();
  const chunks: Chunk[] = [];
  for (const section of splitSections(doc.body)) {
    const base = slugify(section.heading) || "section";
    const count = (seen.get(base) ?? 0) + 1;
    seen.set(base, count);
    const slug = count > 1 ? `${base}-${count}` : base;
    packParagraphs(section.lines[0], maxTokens).forEach((text, i) => {
      chunks.push({
        id: `${doc.meta.id}#${slug}${i > 0 ? `-${i + 1}` : ""}`,
        docId: doc.meta.id,
        title: `${doc.meta.title} — ${section.heading}`,
        heading: section.heading,
        category: doc.meta.category,
        sourceUrl: doc.meta.sourceUrl,
        text,
        tokenEstimate: estimateTokens(text),
      });
    });
  }
  return chunks;
}
