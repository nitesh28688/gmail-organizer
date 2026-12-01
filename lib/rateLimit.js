// Database-backed rate limiter shared by all instances (Prisma RateLimitCounter).
// NOTE: this is async — every caller MUST `await checkRateLimit(...)`.
// On any database error the limiter FAILS CLOSED (denies the request) and logs
// only a sanitized message; keys and error objects are never logged.
import { currentTenant, systemPrisma, tenantPrisma } from "./tenant.js";

function rateLimitClient() {
  const ctx = currentTenant();
  return ctx?.tenantId && ctx?.userId ? tenantPrisma : systemPrisma;
}

const MAX_KEY_CHARS = 200;
const MAX_ATTEMPTS = 2;

function normalizeKey(key) {
  const value = String(key ?? "").slice(0, MAX_KEY_CHARS);
  return value || "anonymous";
}

function normalizeLimit(limit) {
  const value = Number(limit);
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : 10;
}

function normalizeWindow(windowMs) {
  const value = Number(windowMs);
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : 60_000;
}

function deny(windowMs) {
  return {
    allowed: false,
    remaining: 0,
    retryAfter: Math.max(1, Math.ceil(windowMs / 1000)),
  };
}

function retryAfterSeconds(windowStart, windowMs, nowMs) {
  return Math.max(1, Math.ceil((windowStart.getTime() + windowMs - nowMs) / 1000));
}

/**
 * Consume one unit of quota for `key` in the current fixed window.
 * Returns { allowed, remaining, retryAfter } (retryAfter in seconds).
 * Fails closed if the counters table cannot be read or written.
 */
export async function rateLimit(key, limit = 10, windowMs = 60_000) {
  const safeKey = normalizeKey(key);
  const max = normalizeLimit(limit);
  const window = normalizeWindow(windowMs);

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    try {
      const prisma = rateLimitClient();
      const nowMs = Date.now();
      const now = new Date(nowMs);
      const existing = await prisma.rateLimitCounter.findUnique({ where: { key: safeKey } });

      if (!existing) {
        try {
          // First write wins; a concurrent first write raises P2002 and is retried.
          await prisma.rateLimitCounter.create({
            data: { key: safeKey, windowStart: now, count: 1 },
          });
          return { allowed: max >= 1, remaining: Math.max(0, max - 1), retryAfter: 0 };
        } catch (error) {
          if (error?.code === "P2002" && attempt + 1 < MAX_ATTEMPTS) continue;
          throw error;
        }
      }

      if (existing.windowStart.getTime() <= nowMs - window) {
        // Window elapsed: compare-and-set the old windowStart so concurrent
        // resets cannot both succeed; a loser retries against fresh state.
        const reset = await prisma.rateLimitCounter.updateMany({
          where: { id: existing.id, windowStart: existing.windowStart },
          data: { windowStart: now, count: 1 },
        });
        if (reset.count === 0) continue;
        return { allowed: max >= 1, remaining: Math.max(0, max - 1), retryAfter: 0 };
      }

      const updated = await prisma.rateLimitCounter.update({
        where: { id: existing.id },
        data: { count: { increment: 1 } },
      });
      const allowed = updated.count <= max;
      return {
        allowed,
        remaining: Math.max(0, max - updated.count),
        retryAfter: allowed ? 0 : retryAfterSeconds(existing.windowStart, window, Date.now()),
      };
    } catch (error) {
      // Row deleted between read and write: retry against fresh state.
      if (error?.code === "P2025" && attempt + 1 < MAX_ATTEMPTS) continue;
      console.error("Rate limit check failed (denying request):", error?.message || "unknown error");
      return deny(window);
    }
  }

  console.error("Rate limit check exhausted retries (denying request)");
  return deny(window);
}

/**
 * Backwards-compatible boolean form of rateLimit(). Callers must await it.
 */
export async function checkRateLimit(key, maxRequests = 10, windowMs = 60_000) {
  return (await rateLimit(key, maxRequests, windowMs)).allowed;
}
