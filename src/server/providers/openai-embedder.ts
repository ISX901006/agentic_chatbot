import { createOpenAI } from "@ai-sdk/openai";
import { embedMany } from "ai";
import type { Embedder } from "@/server/rag/types";

/** OpenAI embeddings via the Vercel AI SDK, behind our Embedder port. No retries (sustainability). */
export function createOpenAIEmbedder(apiKey: string, model: string): Embedder {
  const openai = createOpenAI({ apiKey });
  return {
    model,
    async embed(texts, signal) {
      const { embeddings } = await embedMany({
        model: openai.embedding(model),
        values: texts,
        maxRetries: 0,
        abortSignal: signal ?? AbortSignal.timeout(10_000),
      });
      return embeddings;
    },
  };
}
