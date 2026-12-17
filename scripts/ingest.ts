/**
 * npm run ingest
 * Chunks knowledge/*.md and, if OPENAI_API_KEY is set, embeds only new or
 * changed chunks (hash cache) into knowledge/embeddings.json. Without a key it
 * reports the chunk count and exits cleanly: retrieval stays BM25-only.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { chunkDocument } from "../src/server/rag/chunker";
import {
  chunkHash,
  EMBEDDINGS_FILE,
  loadEmbeddings,
  loadKnowledgeDocs,
} from "../src/server/rag/loader";
import { createOpenAIEmbedder } from "../src/server/providers/openai-embedder";

function loadDotEnv() {
  for (const file of [".env.local", ".env"]) {
    if (!existsSync(file)) continue;
    for (const line of readFileSync(file, "utf8").split("\n")) {
      const m = /^\s*([A-Z_]+)\s*=\s*(.*)\s*$/.exec(line);
      if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
    }
  }
}

async function main() {
  loadDotEnv();
  const chunks = loadKnowledgeDocs().flatMap((d) => chunkDocument(d));
  console.log(`Chunked ${chunks.length} chunks from knowledge/.`);
  const key = process.env.OPENAI_API_KEY?.trim();
  const model = process.env.OPENAI_EMBEDDING_MODEL?.trim() || "text-embedding-3-small";
  if (!key) {
    console.log("OPENAI_API_KEY not set: skipping embeddings (BM25-only retrieval).");
    return;
  }
  const previous = loadEmbeddings();
  const reusable = previous?.model === model ? previous.chunks : {};
  const todo = chunks.filter((c) => reusable[c.id]?.hash !== chunkHash(c));
  console.log(
    `Embedding ${todo.length} new/changed chunks with ${model} (${chunks.length - todo.length} cached).`,
  );
  const vectors = todo.length
    ? await createOpenAIEmbedder(key, model).embed(
        todo.map((c) => `${c.title}\n${c.text}`),
        AbortSignal.timeout(60_000),
      )
    : [];
  const out: Record<string, { hash: string; vector: number[] }> = {};
  for (const c of chunks) {
    const i = todo.indexOf(c);
    const vector =
      i >= 0 ? vectors[i].map((x) => Math.round(x * 1e5) / 1e5) : reusable[c.id]?.vector;
    if (vector) out[c.id] = { hash: chunkHash(c), vector };
  }
  const dimensions = Object.values(out)[0]?.vector.length ?? 0;
  writeFileSync(
    EMBEDDINGS_FILE,
    JSON.stringify({ model, dimensions, createdAt: new Date().toISOString(), chunks: out }),
  );
  console.log(`Wrote ${Object.keys(out).length} vectors to knowledge/embeddings.json.`);
}

main().catch((err: Error) => {
  console.error(`Ingest failed: ${err.message}`);
  process.exit(1);
});
