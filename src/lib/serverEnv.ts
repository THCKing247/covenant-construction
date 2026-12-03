export function readServerEnv(name: string, env: Record<string, string | undefined> = process.env): string {
  const value = env[name];
  return typeof value === "string" ? value.trim() : "";
}
