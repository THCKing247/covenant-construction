export const DEFAULT_MONTHLY_CAP = 900;
export const DEFAULT_SHARED_MONTHLY_USAGE = 0;
export const DEFAULT_HOURLY_LIMIT = 60;
export const DEFAULT_MINUTE_LIMIT = 10;

export type QuotaLimits = {
  monthlyCap: number;
  sharedMonthlyUsage: number;
  hourlyLimit: number;
  minuteLimit: number;
};

export type QuotaSnapshot = {
  month: string;
  monthCount: number;
  hour: number;
  hourCount: number;
  minute: number;
  minuteCount: number;
};

export type ReserveResult =
  | { allowed: true; next: QuotaSnapshot }
  | { allowed: false; reason: "monthly" | "hourly" | "minute" };

const MONTH_PATTERN = /^\d{4}-\d{2}$/;

function isNonNegativeInt(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= Number.MAX_SAFE_INTEGER;
}

function parseCount(value: string | undefined, fallback: number): number {
  if (value == null) return fallback;
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) return fallback;
  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed)) return fallback;
  return parsed;
}

export function readQuotaLimits(env: Record<string, string | undefined> = process.env): QuotaLimits {
  return {
    monthlyCap: parseCount(env.GOOGLE_PLACES_MONTHLY_CAP, DEFAULT_MONTHLY_CAP),
    sharedMonthlyUsage: parseCount(env.GOOGLE_PLACES_SHARED_MONTHLY_USAGE, DEFAULT_SHARED_MONTHLY_USAGE),
    hourlyLimit: parseCount(env.GOOGLE_PLACES_HOURLY_LIMIT, DEFAULT_HOURLY_LIMIT),
    minuteLimit: parseCount(env.GOOGLE_PLACES_MINUTE_LIMIT, DEFAULT_MINUTE_LIMIT),
  };
}

export function pacificMonth(now: number): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(new Date(now));
  const year = parts.find((part) => part.type === "year")?.value;
  const month = parts.find((part) => part.type === "month")?.value;
  return `${year}-${month}`;
}

export function hourBucket(now: number): number {
  return Math.floor(now / 3_600_000);
}

export function minuteBucket(now: number): number {
  return Math.floor(now / 60_000);
}

export function isQuotaSnapshot(value: unknown): value is QuotaSnapshot {
  if (!value || typeof value !== "object") return false;
  const snapshot = value as Record<string, unknown>;
  return (
    typeof snapshot.month === "string" &&
    MONTH_PATTERN.test(snapshot.month) &&
    isNonNegativeInt(snapshot.monthCount) &&
    isNonNegativeInt(snapshot.hour) &&
    isNonNegativeInt(snapshot.hourCount) &&
    isNonNegativeInt(snapshot.minute) &&
    isNonNegativeInt(snapshot.minuteCount)
  );
}

export function reserveRequest(current: QuotaSnapshot | null, limits: QuotaLimits, now: number): ReserveResult {
  const month = pacificMonth(now);
  const hour = hourBucket(now);
  const minute = minuteBucket(now);
  const sameMonth = current?.month === month;
  const monthCount = sameMonth ? current.monthCount : 0;
  const hourCount = sameMonth && current.hour === hour ? current.hourCount : 0;
  const minuteCount = sameMonth && current.minute === minute ? current.minuteCount : 0;
  const budget = limits.monthlyCap - limits.sharedMonthlyUsage;

  if (budget <= 0 || monthCount >= budget) return { allowed: false, reason: "monthly" };
  if (hourCount >= limits.hourlyLimit) return { allowed: false, reason: "hourly" };
  if (minuteCount >= limits.minuteLimit) return { allowed: false, reason: "minute" };

  return {
    allowed: true,
    next: {
      month,
      monthCount: monthCount + 1,
      hour,
      hourCount: hourCount + 1,
      minute,
      minuteCount: minuteCount + 1,
    },
  };
}
