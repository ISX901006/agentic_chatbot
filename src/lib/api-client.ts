import type { CreateRunInput } from "@/domain/campaign";
import type { AppInfo, RunDetail, RunSummary } from "@/domain/run";

/** Typed error surfaced to ViewModels; `code` mirrors the server's error codes. */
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

/** The only door from the client to the server. Views never call fetch. */
export interface ApiClient {
  getInfo(): Promise<AppInfo>;
  listRuns(): Promise<RunSummary[]>;
  getRun(id: string): Promise<RunDetail>;
  createRun(input: CreateRunInput, signal?: AbortSignal): Promise<RunDetail>;
  approveRun(id: string): Promise<RunDetail>;
  rejectRun(id: string, reason: string): Promise<RunDetail>;
  cancelRun(id: string): Promise<RunDetail>;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: { "content-type": "application/json", ...init?.headers },
    cache: "no-store",
  });
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const err = (body ?? {}) as { error?: { message?: string; code?: string } };
    throw new ApiError(
      err.error?.message ?? `Request failed (${res.status})`,
      res.status,
      err.error?.code ?? "unknown",
    );
  }
  return body as T;
}

export const httpApiClient: ApiClient = {
  getInfo: () => request<AppInfo>("/api/info"),
  listRuns: () => request<{ runs: RunSummary[] }>("/api/runs").then((r) => r.runs),
  getRun: (id) => request<RunDetail>(`/api/runs/${encodeURIComponent(id)}`),
  createRun: (input, signal) =>
    request<RunDetail>("/api/runs", { method: "POST", body: JSON.stringify(input), signal }),
  approveRun: (id) =>
    request<RunDetail>(`/api/runs/${encodeURIComponent(id)}/approve`, {
      method: "POST",
      body: "{}",
    }),
  rejectRun: (id, reason) =>
    request<RunDetail>(`/api/runs/${encodeURIComponent(id)}/reject`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    }),
  cancelRun: (id) =>
    request<RunDetail>(`/api/runs/${encodeURIComponent(id)}/cancel`, {
      method: "POST",
      body: "{}",
    }),
};
