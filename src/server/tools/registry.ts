import type { ZodType } from "zod";
import type { ToolCallRecord } from "@/domain/run";

export type ToolPermission = "read" | "write";

export interface ToolContext {
  runId: string;
  /** Only present when a human approved; required for write tools. */
  approvalToken?: string;
  signal?: AbortSignal;
}

export interface ToolDefinition<I, O> {
  name: string;
  description: string;
  permission: ToolPermission;
  inputSchema: ZodType<I>;
  execute(input: I, ctx: ToolContext): Promise<O>;
  summarize(output: O): string;
}

export class ToolPermissionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ToolPermissionError";
  }
}
export class ToolInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ToolInputError";
  }
}

/** Server-side check that an approval token is valid for this run (injected, e.g. repository lookup). */
export type ApprovalVerifier = (runId: string, token: string) => Promise<boolean>;

export interface ToolInvoker {
  invoke<O>(
    name: string,
    input: unknown,
    ctx: ToolContext,
  ): Promise<{ output: O; record: ToolCallRecord }>;
}

/**
 * Tool registry with least-privilege permissions. Read tools run automatically.
 * Write tools (publishCampaign) require a human approval token that the
 * registry itself verifies, so no agent or LLM output can publish alone.
 */
export class ToolRegistry implements ToolInvoker {
  // Erased generics: each tool validates its own input with its schema before execute().
  private readonly tools = new Map<string, ToolDefinition<unknown, unknown>>();

  constructor(private readonly verifyApproval: ApprovalVerifier) {}

  register<I, O>(tool: ToolDefinition<I, O>): this {
    this.tools.set(tool.name, tool as unknown as ToolDefinition<unknown, unknown>);
    return this;
  }

  /** A view limited to read-only tools from an allow-list: what agents receive. */
  scoped(allowed: string[]): ToolInvoker {
    for (const name of allowed) {
      const tool = this.tools.get(name);
      if (!tool) throw new ToolInputError(`Unknown tool: ${name}`);
      if (tool.permission !== "read")
        throw new ToolPermissionError(`Agents cannot be granted write tool ${name}`);
    }
    return {
      invoke: (name, input, ctx) => {
        if (!allowed.includes(name))
          throw new ToolPermissionError(`Tool ${name} is not granted to this agent`);
        return this.invoke(name, input, ctx);
      },
    };
  }

  async invoke<O>(name: string, input: unknown, ctx: ToolContext) {
    const tool = this.tools.get(name);
    if (!tool) throw new ToolInputError(`Unknown tool: ${name}`);
    await this.authorize(tool, ctx);
    const parsed = tool.inputSchema.safeParse(input);
    if (!parsed.success)
      throw new ToolInputError(`Invalid input for ${name}: ${parsed.error.issues[0]?.message}`);
    const started = performance.now();
    const output = (await tool.execute(parsed.data, ctx)) as O;
    const record: ToolCallRecord = {
      tool: name,
      permission: tool.permission,
      input: parsed.data,
      outputSummary: tool.summarize(output),
      durationMs: Math.round(performance.now() - started),
    };
    return { output, record };
  }

  private async authorize(tool: ToolDefinition<unknown, unknown>, ctx: ToolContext) {
    if (tool.permission === "read") return;
    if (!ctx.approvalToken)
      throw new ToolPermissionError(`${tool.name} requires a human approval token`);
    const ok = await this.verifyApproval(ctx.runId, ctx.approvalToken);
    if (!ok) throw new ToolPermissionError(`Approval token rejected for ${tool.name}`);
  }
}
