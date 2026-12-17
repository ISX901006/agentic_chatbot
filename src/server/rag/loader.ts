import { createHash } from "node:crypto";
import { readdirSync, readFileSync, existsSync } from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import { z } from "zod";
import { frontmatterSchema, type Chunk, type KnowledgeDoc } from "./types";

export const KNOWLEDGE_DIR = path.join(process.cwd(), "knowledge");
export const EMBEDDINGS_FILE = path.join(KNOWLEDGE_DIR, "embeddings.json");

/** Reads and validates every knowledge/*.md file. Invalid frontmatter fails loudly at boot. */
export function loadKnowledgeDocs(): KnowledgeDoc[] {
  // Paths are written inline under "knowledge" so the bundler traces only that folder.
  return readdirSync(path.join(process.cwd(), "knowledge"))
    .filter((f) => f.endsWith(".md"))
    .sort()
    .map((file) => {
      const parsed = matter(readFileSync(path.join(process.cwd(), "knowledge", file), "utf8"));
      const meta = frontmatterSchema.safeParse(parsed.data);
      if (!meta.success)
        throw new Error(`Invalid frontmatter in knowledge/${file}: ${meta.error.message}`);
      return { meta: meta.data, body: parsed.content };
    });
}

export const chunkHash = (c: Chunk) =>
  createHash("sha256").update(c.text).digest("hex").slice(0, 16);

export const embeddingsFileSchema = z.object({
  model: z.string(),
  dimensions: z.number().int().positive(),
  createdAt: z.string(),
  chunks: z.record(z.string(), z.object({ hash: z.string(), vector: z.array(z.number()) })),
});
export type EmbeddingsFile = z.infer<typeof embeddingsFileSchema>;

/** Loads cached chunk vectors if present and valid; returns null otherwise (BM25-only). */
export function loadEmbeddings(): EmbeddingsFile | null {
  const file = path.join(process.cwd(), "knowledge", "embeddings.json");
  if (!existsSync(file)) return null;
  const parsed = embeddingsFileSchema.safeParse(JSON.parse(readFileSync(file, "utf8")));
  return parsed.success ? parsed.data : null;
}
