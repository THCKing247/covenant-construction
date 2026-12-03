import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import {
  hourBucket,
  minuteBucket,
  pacificMonth,
  readQuotaLimits,
  reserveRequest,
  type QuotaLimits,
  type QuotaSnapshot,
} from "./placesQuota";
import { reserveInFile } from "./placesQuotaStore";

const now = Date.parse("2026-12-15T20:00:00Z");
const openLimits: QuotaLimits = {
  monthlyCap: 900,
  sharedMonthlyUsage: 0,
  hourlyLimit: 100,
  minuteLimit: 100,
};

let tempRoot = "";

before(async () => {
  tempRoot = await mkdtemp(path.join(tmpdir(), "cc-quota-"));
});

after(async () => {
  if (tempRoot) await rm(tempRoot, { recursive: true, force: true });
});

function snapshot(overrides: Partial<QuotaSnapshot> = {}): QuotaSnapshot {
  return {
    month: pacificMonth(now),
    monthCount: 0,
    hour: hourBucket(now),
    hourCount: 0,
    minute: minuteBucket(now),
    minuteCount: 0,
    ...overrides,
  };
}

describe("places quota", () => {
  it("uses a 900 request monthly cap unless configured", () => {
    assert.deepEqual(readQuotaLimits({}), {
      monthlyCap: 900,
      sharedMonthlyUsage: 0,
      hourlyLimit: 60,
      minuteLimit: 10,
    });
    assert.deepEqual(reserveRequest(null, { ...openLimits, monthlyCap: 0 }, now), {
      allowed: false,
      reason: "monthly",
    });
    assert.equal(readQuotaLimits({ GOOGLE_PLACES_MONTHLY_CAP: "700" }).monthlyCap, 700);
    assert.equal(readQuotaLimits({ GOOGLE_PLACES_MONTHLY_CAP: "0" }).monthlyCap, 0);
    assert.equal(readQuotaLimits({ GOOGLE_PLACES_MONTHLY_CAP: "nope" }).monthlyCap, 900);
    assert.equal(readQuotaLimits({ GOOGLE_PLACES_SHARED_MONTHLY_USAGE: "125" }).sharedMonthlyUsage, 125);
  });

  it("counts the Pacific month, including the year boundary", () => {
    assert.equal(pacificMonth(now), "2026-12");
    assert.equal(pacificMonth(Date.parse("2026-01-01T07:59:00Z")), "2025-12");
    assert.equal(pacificMonth(Date.parse("2026-01-01T08:00:00Z")), "2026-01");
  });

  it("stops at the monthly cap after shared usage is subtracted", () => {
    const limits: QuotaLimits = { ...openLimits, sharedMonthlyUsage: 100 };
    const allowed = reserveRequest(snapshot({ monthCount: 799 }), limits, now);
    assert.equal(allowed.allowed, true);
    if (allowed.allowed) assert.equal(allowed.next.monthCount, 800);

    const denied = reserveRequest(snapshot({ monthCount: 800 }), limits, now);
    assert.deepEqual(denied, { allowed: false, reason: "monthly" });
  });

  it("allows the 900th request and refuses the next one", () => {
    const allowed = reserveRequest(snapshot({ monthCount: 899 }), openLimits, now);
    assert.equal(allowed.allowed, true);
    if (!allowed.allowed) return;
    assert.equal(allowed.next.monthCount, 900);
    assert.deepEqual(reserveRequest(allowed.next, openLimits, now), { allowed: false, reason: "monthly" });
  });

  it("resets the count in a new month and enforces the short windows", () => {
    const exhausted = snapshot({ month: "2026-12", monthCount: 900, hourCount: 60, minuteCount: 10 });
    const nextMonth = reserveRequest(
      exhausted,
      { ...openLimits, hourlyLimit: 60, minuteLimit: 10 },
      Date.parse("2027-01-15T20:00:00Z"),
    );
    assert.equal(nextMonth.allowed, true);
    if (nextMonth.allowed) assert.equal(nextMonth.next.monthCount, 1);

    const hourlyLimits = { ...openLimits, hourlyLimit: 1, minuteLimit: 10 };
    const first = reserveRequest(null, hourlyLimits, now);
    assert.equal(first.allowed, true);
    if (!first.allowed) return;
    assert.deepEqual(reserveRequest(first.next, hourlyLimits, now), { allowed: false, reason: "hourly" });
    assert.equal(reserveRequest(first.next, hourlyLimits, now + 3_600_000).allowed, true);

    const minuteLimits = { ...openLimits, minuteLimit: 1 };
    const minute = reserveRequest(null, minuteLimits, now);
    assert.equal(minute.allowed, true);
    if (!minute.allowed) return;
    assert.deepEqual(reserveRequest(minute.next, minuteLimits, now), { allowed: false, reason: "minute" });
  });

  it("persists counts without resetting a corrupt record", async () => {
    const filePath = path.join(tempRoot, "quota.json");
    assert.equal(await reserveInFile(filePath, openLimits, now), "ok");
    assert.equal(await reserveInFile(filePath, openLimits, now), "ok");
    const saved = JSON.parse(await readFile(filePath, "utf8")) as QuotaSnapshot;
    assert.equal(saved.monthCount, 2);
    assert.equal(saved.month, "2026-12");

    const cappedPath = path.join(tempRoot, "capped.json");
    const capped = snapshot({ monthCount: 900 });
    await writeFile(cappedPath, JSON.stringify(capped), "utf8");
    assert.equal(await reserveInFile(cappedPath, openLimits, now), "monthly");
    assert.equal(JSON.parse(await readFile(cappedPath, "utf8")).monthCount, 900);

    const brokenPath = path.join(tempRoot, "broken.json");
    await writeFile(brokenPath, "{", "utf8");
    assert.equal(await reserveInFile(brokenPath, openLimits, now), "unavailable");
    assert.equal(await readFile(brokenPath, "utf8"), "{");
  });

  it("does not lose increments when requests overlap", async () => {
    const filePath = path.join(tempRoot, "parallel.json");
    const results = await Promise.all(
      Array.from({ length: 15 }, () => reserveInFile(filePath, { ...openLimits, minuteLimit: 10 }, now)),
    );
    assert.equal(results.filter((result) => result === "ok").length, 10);
    assert.equal(results.filter((result) => result === "minute").length, 5);
    const saved = JSON.parse(await readFile(filePath, "utf8")) as QuotaSnapshot;
    assert.equal(saved.minuteCount, 10);
    assert.equal(saved.monthCount, 10);
  });
});
