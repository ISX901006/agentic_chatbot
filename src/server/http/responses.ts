import { ZodError, type ZodType } from "zod";
import { InvalidStateError } from "@/server/orchestrator/errors";
import { RunNotFoundError } from "@/server/repositories/run-repository";
import { CapacityError } from "@/server/services/run-service";
import { ToolPermissionError } from "@/server/tools/registry";

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly headers: Record<string, string> = {},
  ) {
    super(message);
  }
}

const MAX_BODY_BYTES = 8_000;

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  Response.json(body, { status, headers: { "cache-control": "no-store", ...headers } });

export const ok = (body: unknown, status = 200) => json(body, status);

/** Parse + Zod-validate a JSON body with a size cap (input guardrail). */
export async function parseBody<T>(req: Request, schema: ZodType<T>): Promise<T> {
  const text = await req.text();
  if (text.length > MAX_BODY_BYTES)
    throw new HttpError(413, "payload_too_large", "Request body too large");
  let raw: unknown;
  try {
    raw = text ? JSON.parse(text) : {};
  } catch {
    throw new HttpError(400, "invalid_json", "Body must be valid JSON");
  }
  return schema.parse(raw);
}

/** Maps typed errors to HTTP responses. Unknown errors return a generic message (no internals leaked). */
export function toErrorResponse(err: unknown): Response {
  if (err instanceof HttpError)
    return json({ error: { code: err.code, message: err.message } }, err.status, err.headers);
  if (err instanceof ZodError) {
    return json(
      { error: { code: "validation_error", message: err.issues[0]?.message ?? "Invalid input" } },
      400,
    );
  }
  if (err instanceof RunNotFoundError) {
    return json(
      {
        error: {
          code: "not_found",
          message: "Run not found. The in-memory store may have restarted; start a new campaign.",
        },
      },
      404,
    );
  }
  if (err instanceof InvalidStateError)
    return json({ error: { code: "invalid_state", message: err.message } }, 409);
  if (err instanceof CapacityError)
    return json({ error: { code: "capacity", message: err.message } }, 503);
  if (err instanceof ToolPermissionError)
    return json({ error: { code: "forbidden", message: err.message } }, 403);
  console.error("Unhandled API error:", (err as Error)?.name);
  return json({ error: { code: "internal", message: "Something went wrong" } }, 500);
}

const ID_PATTERN = /^run_[a-z0-9]{8,32}$/;
export function assertRunId(id: string): string {
  if (!ID_PATTERN.test(id)) throw new HttpError(400, "invalid_id", "Invalid run id");
  return id;
}
