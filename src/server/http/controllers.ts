import "server-only";
import { after } from "next/server";
import { createRunInputSchema, rejectInputSchema } from "@/domain/campaign";
import { getContainer } from "@/server/container";
import { clientKey, RateLimiter } from "./rate-limit";
import { assertRunId, HttpError, ok, parseBody, toErrorResponse } from "./responses";

/**
 * Controllers: parse, validate, delegate, map errors. No business rules here.
 * Route files under src/app/api only bind HTTP verbs to these functions.
 */
const createLimiter = new RateLimiter(5, 60_000);
const decisionLimiter = new RateLimiter(30, 60_000);

type Ctx = { params: Promise<{ id: string }> };

function limit(limiter: RateLimiter, req: Request) {
  const wait = limiter.check(clientKey(req.headers));
  if (wait > 0)
    throw new HttpError(429, "rate_limited", `Too many requests. Try again in ${wait}s.`, {
      "retry-after": String(wait),
    });
}

const handle = (fn: () => Promise<Response>) => fn().catch(toErrorResponse);

export const getInfo = () => handle(async () => ok(getContainer().info));

export const listRuns = () => handle(async () => ok({ runs: await getContainer().service.list() }));

export const createRun = (req: Request) =>
  handle(async () => {
    limit(createLimiter, req);
    const input = await parseBody(req, createRunInputSchema);
    const { detail, execute } = await getContainer().service.create(input);
    // Respond immediately; the orchestrator continues after the response and the UI polls.
    after(() => execute());
    return ok(detail, 201);
  });

export const getRun = (_req: Request, ctx: Ctx) =>
  handle(async () => ok(await getContainer().service.get(assertRunId((await ctx.params).id))));

export const approveRun = (req: Request, ctx: Ctx) =>
  handle(async () => {
    limit(decisionLimiter, req);
    return ok(await getContainer().service.approve(assertRunId((await ctx.params).id)));
  });

export const rejectRun = (req: Request, ctx: Ctx) =>
  handle(async () => {
    limit(decisionLimiter, req);
    const { reason } = await parseBody(req, rejectInputSchema);
    return ok(await getContainer().service.reject(assertRunId((await ctx.params).id), reason));
  });

export const cancelRun = (req: Request, ctx: Ctx) =>
  handle(async () => {
    limit(decisionLimiter, req);
    return ok(await getContainer().service.cancel(assertRunId((await ctx.params).id)));
  });
