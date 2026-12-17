import { z } from "zod";

const blankToUndefined = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

/** Env validation boundary. Secrets are read here only and never logged or returned. */
const envSchema = z.object({
  OPENAI_API_KEY: z.preprocess(blankToUndefined, z.string().min(10).optional()),
  OPENAI_MODEL: z.preprocess(blankToUndefined, z.string().min(1).optional()),
  OPENAI_EMBEDDING_MODEL: z.preprocess(
    blankToUndefined,
    z.string().default("text-embedding-3-small"),
  ),
  DATABASE_URL: z.preprocess(blankToUndefined, z.url().optional()),
});

export interface ServerConfig {
  mode: "openai" | "demo";
  openaiApiKey: string | null;
  model: string | null;
  embeddingModel: string;
  databaseUrl: string | null;
}

export function readConfig(source: Record<string, string | undefined> = process.env): ServerConfig {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    // Report which variable is malformed without echoing its value.
    const names = parsed.error.issues.map((i) => i.path.join(".")).join(", ");
    throw new Error(`Invalid environment configuration: ${names}`);
  }
  const env = parsed.data;
  const live = Boolean(env.OPENAI_API_KEY && env.OPENAI_MODEL);
  return {
    mode: live ? "openai" : "demo",
    openaiApiKey: live ? (env.OPENAI_API_KEY ?? null) : null,
    model: live ? (env.OPENAI_MODEL ?? null) : null,
    embeddingModel: env.OPENAI_EMBEDDING_MODEL,
    databaseUrl: env.DATABASE_URL ?? null,
  };
}
