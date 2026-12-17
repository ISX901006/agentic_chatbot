import { createOpenAI } from "@ai-sdk/openai";
import { generateText, Output } from "ai";
import { LlmError, type LlmProvider, type LlmRequest, type LlmResponse } from "./llm";

const CALL_TIMEOUT_MS = 40_000;
const MAX_OUTPUT_TOKENS = 1800;

/**
 * OpenAI via the Vercel AI SDK. Output.json() returns parsed JSON without
 * SDK-side schema enforcement so that our Zod layer (with one repair retry)
 * owns validation and its errors are visible in the trace. SDK retries are
 * disabled: we never silently burn tokens on blind retries.
 */
export function createOpenAIProvider(apiKey: string, model: string): LlmProvider {
  const openai = createOpenAI({ apiKey });
  return {
    mode: "openai",
    model,
    async generateJson(req: LlmRequest): Promise<LlmResponse> {
      const signal = req.signal
        ? AbortSignal.any([req.signal, AbortSignal.timeout(CALL_TIMEOUT_MS)])
        : AbortSignal.timeout(CALL_TIMEOUT_MS);
      try {
        const result = await generateText({
          model: openai(model),
          system: req.system,
          prompt: req.prompt,
          output: Output.json(),
          maxRetries: 0,
          maxOutputTokens: MAX_OUTPUT_TOKENS,
          abortSignal: signal,
        });
        return {
          output: result.output,
          usage: {
            inputTokens: result.usage.inputTokens ?? null,
            outputTokens: result.usage.outputTokens ?? null,
          },
        };
      } catch (err) {
        if (req.signal?.aborted) throw err;
        // Never include request bodies or keys in error text.
        throw new LlmError(`OpenAI ${req.task} call failed: ${(err as Error).name}`);
      }
    },
  };
}
