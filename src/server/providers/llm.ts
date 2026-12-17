export type LlmTask = "plan" | "research" | "draft" | "judge";

export interface LlmRequest {
  task: LlmTask;
  system: string;
  prompt: string;
  /** Structured input; real models see it via `prompt`, the mock provider reads it directly. */
  input: unknown;
  signal?: AbortSignal;
}

export interface LlmUsage {
  inputTokens: number | null;
  outputTokens: number | null;
}

export interface LlmResponse {
  /** Parsed JSON, NOT yet validated: agents validate with Zod (layer 1). */
  output: unknown;
  usage: LlmUsage | null;
}

/** Our own provider port: agents never import an SDK directly. */
export interface LlmProvider {
  readonly mode: "openai" | "demo";
  readonly model: string;
  generateJson(request: LlmRequest): Promise<LlmResponse>;
}

export class LlmError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LlmError";
  }
}
