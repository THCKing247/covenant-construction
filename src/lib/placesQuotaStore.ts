import { mkdir, readFile, writeFile } from "fs/promises";
import path from "path";
import {
  isQuotaSnapshot,
  readQuotaLimits,
  reserveRequest,
  type QuotaLimits,
  type QuotaSnapshot,
} from "./placesQuota";

export type QuotaDecision = "ok" | "monthly" | "hourly" | "minute" | "unavailable";

const STORE_NAME = "google-places-quota";
const QUOTA_KEY = "requests";
const WRITE_ATTEMPTS = 5;

const fileLocks = new Map<string, Promise<void>>();
const memoryQuota = new Map<string, QuotaSnapshot>();

export function quotaFilePath(): string {
  return path.join(process.cwd(), ".data", "google-places-quota.json");
}

function withFileLock<T>(filePath: string, task: () => Promise<T>): Promise<T> {
  const previous = fileLocks.get(filePath) ?? Promise.resolve();
  const run = previous.then(task, task);
  fileLocks.set(
    filePath,
    run.then(
      () => undefined,
      () => undefined,
    ),
  );
  return run;
}

async function readSnapshot(filePath: string): Promise<QuotaSnapshot | null | "invalid"> {
  try {
    const raw = await readFile(filePath, "utf8");
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return "invalid";
    }
    return isQuotaSnapshot(parsed) ? parsed : "invalid";
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT") return null;
    return "invalid";
  }
}

export async function reserveInFile(filePath: string, limits: QuotaLimits, now: number): Promise<QuotaDecision> {
  return withFileLock(filePath, async () => {
    const current = await readSnapshot(filePath);
    if (current === "invalid") return "unavailable";
    const decision = reserveRequest(current, limits, now);
    if (!decision.allowed) return decision.reason;
    await mkdir(path.dirname(filePath), { recursive: true });
    await writeFile(filePath, `${JSON.stringify(decision.next)}\n`, "utf8");
    return "ok";
  });
}

async function reserveWithBlobs(limits: QuotaLimits, now: number): Promise<QuotaDecision> {
  const { getStore } = await import("@netlify/blobs");
  const store = getStore({ name: STORE_NAME, consistency: "strong" });

  for (let attempt = 0; attempt < WRITE_ATTEMPTS; attempt += 1) {
    const entry = await store.getWithMetadata(QUOTA_KEY, { type: "json", consistency: "strong" });
    if (entry && (!entry.etag || !isQuotaSnapshot(entry.data))) return "unavailable";
    const decision = reserveRequest(entry ? entry.data : null, limits, now);
    if (!decision.allowed) return decision.reason;
    const written = await store.setJSON(
      QUOTA_KEY,
      decision.next,
      entry?.etag ? { onlyIfMatch: entry.etag } : { onlyIfNew: true },
    );
    if (written.modified) return "ok";
  }

  return "unavailable";
}

function reserveInMemory(limits: QuotaLimits, now: number): QuotaDecision {
  const decision = reserveRequest(memoryQuota.get(QUOTA_KEY) ?? null, limits, now);
  if (!decision.allowed) return decision.reason;
  memoryQuota.set(QUOTA_KEY, decision.next);
  return "ok";
}

export async function reservePlacesRequest(now = Date.now()): Promise<QuotaDecision> {
  const limits = readQuotaLimits();
  try {
    if (process.env.NETLIFY === "true") return await reserveWithBlobs(limits, now);
    return await reserveInFile(quotaFilePath(), limits, now);
  } catch {
    console.error("Google Places quota store is unavailable; using an in-memory limit");
    return reserveInMemory(limits, now);
  }
}
