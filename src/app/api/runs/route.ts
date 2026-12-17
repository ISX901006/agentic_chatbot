import { createRun, listRuns } from "@/server/http/controllers";

export const dynamic = "force-dynamic";
// The orchestrator keeps running after the response (next/server after()).
export const maxDuration = 300;
export const GET = listRuns;
export const POST = createRun;
