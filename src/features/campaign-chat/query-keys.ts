export const queryKeys = {
  info: ["info"] as const,
  runs: ["runs"] as const,
  run: (id: string) => ["runs", id] as const,
};
