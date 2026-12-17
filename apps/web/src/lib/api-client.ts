import type { ZodType } from "zod";
import { type CreateRunInput, refineInputSchema } from "@/lib/contracts/campaign";
import { type ChannelCopy, editVariantInputSchema } from "@/lib/contracts/copy";
import {
  apiErrorSchema,
  appInfoSchema,
  runDetailSchema,
  runListSchema,
  type AppInfo,
  type RunDetail,
  type RunSummary,
} from "@/lib/contracts/run";

/** Typed error surfaced to ViewModels; `code` mirrors the backend {error: {code, message}} shape. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/** The only door from the client to the backend. Views never call fetch. */
export interface ApiClient {
  getInfo(): Promise<AppInfo>;
  listRuns(): Promise<RunSummary[]>;
  getRun(id: string): Promise<RunDetail>;
  createRun(input: CreateRunInput, signal?: AbortSignal): Promise<RunDetail>;
  approveRun(id: string): Promise<RunDetail>;
  rejectRun(id: string, reason: string): Promise<RunDetail>;
  cancelRun(id: string): Promise<RunDetail>;
  editVariant(runId: string, variantId: string, copy: ChannelCopy): Promise<RunDetail>;
  refineRun(id: string, instruction: string): Promise<RunDetail>;
}

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/** Maps any failed response (or network failure) to an ApiError with a user-safe message. */
export async function toApiError(res: Response): Promise<ApiError> {
  const body: unknown = await res.json().catch(() => null);
  const parsed = apiErrorSchema.safeParse(body);
  if (parsed.success)
    return new ApiError(parsed.data.error.message, res.status, parsed.data.error.code);
  if (res.status === 429)
    return new ApiError("Too many requests. Please wait a moment.", 429, "rate_limited");
  if (res.status >= 500)
    return new ApiError(
      "The agent service is unavailable. Please retry.",
      res.status,
      "server_error",
    );
  return new ApiError(`Request failed (${res.status})`, res.status, "unknown");
}

export function createApiClient(
  baseUrl: string,
  fetchImpl: FetchLike = (i, init) => fetch(i, init),
): ApiClient {
  const base = baseUrl.replace(/\/+$/, "");

  async function request<T>(path: string, schema: ZodType<T>, init?: RequestInit): Promise<T> {
    let res: Response;
    try {
      res = await fetchImpl(`${base}${path}`, {
        ...init,
        headers: { "content-type": "application/json", ...init?.headers },
        cache: "no-store",
      });
    } catch (err) {
      if ((err as Error).name === "AbortError") throw err;
      throw new ApiError(
        "Cannot reach the agent service. It may be waking up; retry in a few seconds.",
        0,
        "network",
      );
    }
    if (!res.ok) throw await toApiError(res);
    const parsed = schema.safeParse(await res.json().catch(() => null));
    if (!parsed.success)
      throw new ApiError(
        "Unexpected response shape from the API (contract mismatch).",
        res.status,
        "contract",
      );
    return parsed.data;
  }

  const post = (body: unknown = {}, signal?: AbortSignal): RequestInit => ({
    method: "POST",
    body: JSON.stringify(body),
    signal,
  });
  const run = (id: string) => `/api/runs/${encodeURIComponent(id)}`;

  return {
    getInfo: () => request("/api/info", appInfoSchema),
    listRuns: () => request("/api/runs", runListSchema).then((r) => r.runs),
    getRun: (id) => request(run(id), runDetailSchema),
    createRun: (input, signal) => request("/api/runs", runDetailSchema, post(input, signal)),
    approveRun: (id) => request(`${run(id)}/approve`, runDetailSchema, post()),
    rejectRun: (id, reason) => request(`${run(id)}/reject`, runDetailSchema, post({ reason })),
    cancelRun: (id) => request(`${run(id)}/cancel`, runDetailSchema, post()),
    refineRun: (id, instruction) =>
      request(`${run(id)}/refine`, runDetailSchema, post(refineInputSchema.parse({ instruction }))),
    editVariant: (runId, variantId, copy) =>
      request(`${run(runId)}/variants/${encodeURIComponent(variantId)}`, runDetailSchema, {
        method: "PUT",
        body: JSON.stringify(editVariantInputSchema.parse({ copy })),
      }),
  };
}

export const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000";
export const httpApiClient: ApiClient = createApiClient(API_BASE_URL);
