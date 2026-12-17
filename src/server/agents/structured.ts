import type { ZodError, ZodType } from "zod";
import type { ValidationLayerResult } from "@/domain/run";
import type { LlmProvider, LlmRequest, LlmUsage } from "@/server/providers/llm";

export class SchemaValidationError extends Error {
  constructor(
    message: string,
    readonly issues: string,
  ) {
    super(message);
    this.name = "SchemaValidationError";
  }
}

export function formatIssues(error: ZodError): string {
  return error.issues
    .slice(0, 6)
    .map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`)
    .join("; ");
}

export interface Validated<T> {
  data: T;
  attempts: number;
  layer: ValidationLayerResult;
  usage: LlmUsage[];
}

/**
 * Validation layer 1. Call the model, validate with Zod; on failure make
 * exactly ONE repair call that includes the validation errors. If that also
 * fails, throw: the step fails visibly and no fake text is produced.
 */
export async function generateValidated<T>(
  llm: LlmProvider,
  req: LlmRequest,
  schema: ZodType<T>,
): Promise<Validated<T>> {
  const first = await llm.generateJson(req);
  const p1 = schema.safeParse(first.output);
  const usage = [first.usage].filter((u): u is LlmUsage => u !== null);
  if (p1.success) {
    return {
      data: p1.data,
      attempts: 1,
      usage,
      layer: { layer: 1, name: "Schema", status: "pass", details: ["Valid JSON on first attempt"] },
    };
  }
  const issues = formatIssues(p1.error);
  const repair: LlmRequest = {
    ...req,
    prompt: `${req.prompt}\n\nYour previous JSON failed validation: ${issues}\nReturn ONLY the corrected JSON object with the exact shape requested.`,
  };
  const second = await llm.generateJson(repair);
  if (second.usage) usage.push(second.usage);
  const p2 = schema.safeParse(second.output);
  if (!p2.success) {
    throw new SchemaValidationError(
      `Schema validation failed after one repair retry: ${formatIssues(p2.error)}`,
      formatIssues(p2.error),
    );
  }
  return {
    data: p2.data,
    attempts: 2,
    usage,
    layer: { layer: 1, name: "Schema", status: "warn", details: [`Repaired after: ${issues}`] },
  };
}
