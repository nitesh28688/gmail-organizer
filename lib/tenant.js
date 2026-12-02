// Request-scoped tenant + user context. Every Prisma query in lib/ and app/api/
// goes through `tenantPrisma`, which sets `app.current_tenant_id` and
// `app.current_user_id` with set_config(..., true) inside a transaction so
// Postgres RLS scopes every query to the authenticated (tenantId, userId).
// No context = no rows (and no writes). No request-local identity is ever
// stored in globalThis.
import { AsyncLocalStorage } from "node:async_hooks";
import { prisma as basePrisma } from "./prisma.js";
import { verifyEmbedSession } from "./embed-token.js";

export const DEFAULT_TENANT_ID = "tenant_default";
export const DEFAULT_TENANT_CLIENT_ID = "standalone";
export const EMBED_SESSION_HEADER = "x-lm-embed-session";

// Share the AsyncLocalStorage *mechanism* (never request context values) across
// Next.js server chunks so storage.run() and storage.getStore() refer to the
// same AsyncLocalStorage instance. Each request's ctx stays isolated to its
// own async execution tree.
const ALS_KEY = Symbol.for("linear-mail.tenant-als");
const storage = globalThis[ALS_KEY] || (globalThis[ALS_KEY] = new AsyncLocalStorage());

function currentCtx() {
  return storage.getStore() || null;
}

/** Models protected by user + tenant RLS policies. */
export const TENANT_SCOPED_MODELS = Object.freeze([
  "Account", "Session", "User", "Label", "Filter", "Alias",
  "SmtpCredential", "EmailTracking", "AuditRule", "SentMessage",
  "RateLimitCounter", "ScheduledTask",
]);

const SYSTEM_ONLY_MODELS = new Set(["tenant", "verificationtoken", "allowedemail"]);
const USER_ID_MODELS = new Set([
  "account", "session", "label", "filter", "alias",
  "smtpcredential", "emailtracking", "auditrule", "sentmessage", "scheduledtask",
]);
const TENANT_ONLY_MODELS = new Set(["ratelimitcounter"]);

const WHERE_METHODS = new Set([
  "findMany", "findFirst", "findFirstOrThrow", "count", "aggregate",
  "groupBy", "updateMany", "deleteMany",
]);
const WRITE_METHODS = new Set([
  "create", "createMany", "update", "updateMany", "upsert", "delete", "deleteMany",
]);

function modelKey(model) {
  return String(model || "").toLowerCase();
}

function readOnlyError(message = "Read-only session: writes are blocked while impersonating") {
  const err = new Error(message);
  err.code = "READ_ONLY_SESSION";
  return err;
}

export function isReadOnlyError(error) {
  return error?.code === "READ_ONLY_SESSION" || /Read-only session:/i.test(String(error?.message || ""));
}

function validateWriteRow(key, row, tenantId, userId, { stampMissing = false } = {}) {
  if (!row || typeof row !== "object" || Array.isArray(row)) return row;
  if (row.tenantId !== undefined && row.tenantId !== tenantId) {
    throw new Error("Cross-tenant access denied");
  }
  if (USER_ID_MODELS.has(key) && userId && row.userId !== undefined && row.userId !== userId) {
    throw new Error("Cross-user access denied");
  }
  if (key === "user" && userId && row.id !== undefined && row.id !== userId) {
    throw new Error("Cross-user access denied");
  }
  if (!stampMissing) return row;
  const next = { ...row, tenantId };
  if (USER_ID_MODELS.has(key) && userId) {
    next.userId = userId;
  }
  return next;
}

/**
 * Pure helper (unit-testable): adds tenantId + userId predicates to every query
 * that accepts a `where` (using AND so caller filters cannot override scope),
 * validates and stamps ownership on created rows, and blocks ownership
 * reassignment in updates. Unique-key operations leave `where` intact because
 * Prisma rejects extra keys there; Postgres RLS enforces ownership on those.
 */
export function scopeQueryArgs(model, method, args, tenantId, userId = null) {
  const key = modelKey(model);
  if (SYSTEM_ONLY_MODELS.has(key)) {
    throw new Error("System-only model access denied on tenantPrisma");
  }
  const isUserModel = key === "user";
  const isUserOwned = USER_ID_MODELS.has(key);
  const isTenantOnly = TENANT_ONLY_MODELS.has(key);
  if ((!isUserModel && !isUserOwned && !isTenantOnly) || !tenantId) return args;

  const scopeFilter = isUserModel
    ? { tenantId, ...(userId ? { id: userId } : {}) }
    : isUserOwned
      ? { tenantId, ...(userId ? { userId } : {}) }
      : { tenantId };

  if (args == null) {
    return WHERE_METHODS.has(method) ? { where: scopeFilter } : args;
  }
  if (typeof args !== "object" || Array.isArray(args)) return args;
  const scoped = { ...args };

  if (WHERE_METHODS.has(method)) {
    scoped.where = scoped.where && Object.keys(scoped.where).length > 0
      ? { AND: [scoped.where, scopeFilter] }
      : scopeFilter;
  }

  if (method === "create" && scoped.data && !Array.isArray(scoped.data)) {
    scoped.data = validateWriteRow(key, scoped.data, tenantId, userId, { stampMissing: true });
  } else if (method === "createMany" && scoped.data) {
    scoped.data = Array.isArray(scoped.data)
      ? scoped.data.map((row) => validateWriteRow(key, row, tenantId, userId, { stampMissing: true }))
      : validateWriteRow(key, scoped.data, tenantId, userId, { stampMissing: true });
  } else if (method === "upsert") {
    scoped.create = validateWriteRow(key, scoped.create || {}, tenantId, userId, { stampMissing: true });
    if (scoped.update) {
      scoped.update = validateWriteRow(key, scoped.update, tenantId, userId, { stampMissing: false });
    }
  } else if ((method === "update" || method === "updateMany") && scoped.data) {
    scoped.data = validateWriteRow(key, scoped.data, tenantId, userId, { stampMissing: false });
  }

  return scoped;
}

/** Explicit app-level check for tenant + user ownership; RLS remains authoritative. */
export function assertTenantOwned(ctx, row) {
  if (!ctx?.tenantId || !row || row.tenantId !== ctx.tenantId) {
    throw new Error("Cross-tenant access denied");
  }
  if (ctx.userId) {
    if (Object.prototype.hasOwnProperty.call(row, "userId") && row.userId !== undefined) {
      if (row.userId !== ctx.userId) throw new Error("Cross-user access denied");
    } else if (Object.prototype.hasOwnProperty.call(row, "id") && row.id !== undefined) {
      if (row.id !== ctx.userId) throw new Error("Cross-user access denied");
    }
  }
  return row;
}

function assertWritable(ctx, method) {
  if (ctx?.impersonating && WRITE_METHODS.has(method)) {
    throw readOnlyError();
  }
}

function createTenantScopedPrisma(resolveCtx) {
  const delegates = new Map();
  return new Proxy(basePrisma, {
    get(target, prop) {
      if (typeof prop !== "string") return Reflect.get(target, prop);
      if (prop === "then") return undefined;
      if (prop.startsWith("$")) {
        throw new Error(`Direct ${prop} calls are not allowed on tenantPrisma`);
      }
      if (SYSTEM_ONLY_MODELS.has(modelKey(prop))) {
        throw new Error("System-only model access denied on tenantPrisma");
      }
      const delegate = Reflect.get(target, prop);
      if (!delegate || typeof delegate !== "object") return delegate;
      if (!delegates.has(prop)) {
        delegates.set(prop, new Proxy(delegate, {
          get(inner, method) {
            if (typeof method !== "string") return Reflect.get(inner, method);
            const fn = Reflect.get(inner, method);
            if (typeof fn !== "function") return fn;
            return async (...args) => {
              const ctx = resolveCtx();
              assertWritable(ctx, method);
              const scopedArgs = scopeQueryArgs(prop, method, args[0], ctx.tenantId, ctx.userId);
              const rest = args.slice(1);
              return target.$transaction(async (tx) => {
                await tx.$executeRaw`SELECT set_config('app.current_tenant_id', ${ctx.tenantId}, true), set_config('app.current_user_id', ${ctx.userId}, true)`;
                return tx[prop][method](scopedArgs, ...rest);
              });
            };
          },
        }));
      }
      return delegates.get(prop);
    },
  });
}

function createSystemPrisma() {
  const delegates = new Map();
  return new Proxy(basePrisma, {
    get(target, prop) {
      if (typeof prop !== "string") return Reflect.get(target, prop);
      if (prop === "then") return undefined;
      if (prop.startsWith("$")) {
        if (prop === "$transaction") {
          return async (arg, ...rest) => {
            if (typeof arg === "function") {
              return target.$transaction(async (tx) => {
                await tx.$executeRaw`SET LOCAL ROLE lm_system`;
                return arg(tx);
              }, ...rest);
            }
            return target.$transaction(arg, ...rest);
          };
        }
        throw new Error(`Direct ${prop} calls are not allowed on systemPrisma`);
      }
      const delegate = Reflect.get(target, prop);
      if (!delegate || typeof delegate !== "object") return delegate;
      if (!delegates.has(prop)) {
        delegates.set(prop, new Proxy(delegate, {
          get(inner, method) {
            if (typeof method !== "string") return Reflect.get(inner, method);
            const fn = Reflect.get(inner, method);
            if (typeof fn !== "function") return fn;
            return async (...args) => {
              return target.$transaction(async (tx) => {
                await tx.$executeRaw`SET LOCAL ROLE lm_system`;
                return tx[prop][method](...args);
              });
            };
          },
        }));
      }
      return delegates.get(prop);
    },
  });
}

/**
 * Normal application Prisma client. Requires active AsyncLocalStorage context
 * with both `tenantId` and `userId`, and enforces user+tenant Postgres RLS.
 */
export const tenantPrisma = createTenantScopedPrisma(() => {
  const ctx = currentCtx();
  if (!ctx?.tenantId || !ctx?.userId) {
    throw new Error("Tenant context required for database access");
  }
  return ctx;
});

/**
 * Explicit bootstrap/system Prisma client (NextAuth adapter, resolveContext,
 * embed tenant upsert, cron task/watch scan, Pub/Sub webhook, open tracking,
 * unauthenticated rate-limiting). Uses `SET LOCAL ROLE lm_system` inside a
 * transaction — never `BYPASSRLS` and never silently used by normal routes.
 */
export const systemPrisma = createSystemPrisma();

export function currentTenant() {
  return currentCtx();
}

function normalizeContext(ctxOrSession) {
  const raw = ctxOrSession?.user ? ctxOrSession.user : ctxOrSession;
  const tenantId = raw?.tenantId;
  const userId = raw?.userId || raw?.id;
  if (!tenantId || !userId) {
    throw new Error("Tenant and user context required");
  }
  return {
    tenantId,
    userId,
    email: raw.email || null,
    impersonating: Boolean(raw.impersonating),
    source: raw.source || "app",
  };
}

export function runWithTenant(ctxOrSession, fn) {
  const ctx = normalizeContext(ctxOrSession);
  return storage.run(ctx, fn);
}

async function resolveContext() {
  const { headers } = await import("next/headers");
  const requestHeaders = await headers();
  const token = requestHeaders.get(EMBED_SESSION_HEADER);
  if (token) {
    const payload = verifyEmbedSession(token);
    if (!payload) throw new Error("Invalid embed session");
    return {
      tenantId: payload.tenantId,
      userId: payload.userId,
      email: payload.email,
      impersonating: payload.impersonating,
      source: "embed",
    };
  }

  const { getServerSession } = await import("next-auth");
  const { authOptions } = await import("../app/api/auth/[...nextauth]/route.js");
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return null;
  const user = await systemPrisma.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, tenantId: true, email: true },
  });
  if (!user) return null;
  return {
    tenantId: user.tenantId || DEFAULT_TENANT_ID,
    userId: user.id,
    email: session.user.email || user.email,
    impersonating: false,
    source: "standalone",
  };
}

/**
 * Drop-in replacement for `getServerSession(authOptions)` in API routes.
 * Always re-resolves the real NextAuth or embed session; never returns cached
 * or global identity. Callers must wrap DB/Gmail work in `runWithTenant(session, fn)`.
 */
export async function getTenantSession() {
  try {
    const ctx = await resolveContext();
    if (!ctx) return null;
    return {
      user: {
        id: ctx.userId,
        userId: ctx.userId,
        email: ctx.email,
        tenantId: ctx.tenantId,
        impersonating: ctx.impersonating,
        source: ctx.source,
      },
    };
  } catch (error) {
    if (/Invalid embed session/i.test(String(error?.message || ""))) {
      return null;
    }
    throw error;
  }
}

/**
 * Resolves the fresh session, rejects unauthenticated requests with 401, and
 * executes `handler(session)` inside `runWithTenant(session, ...)`.
 */
export async function withTenantSession(handler, { unauthorizedResponse } = {}) {
  const session = await getTenantSession();
  if (!session?.user) {
    if (unauthorizedResponse) return unauthorizedResponse();
    const { NextResponse } = await import("next/server");
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return runWithTenant(session, () => handler(session));
}

/** Server-side write gate for non-Prisma side effects (Gmail/SMTP/HTTP). */
export function assertWritableRequest() {
  const ctx = currentCtx();
  if (!ctx?.tenantId || !ctx?.userId) {
    throw new Error("Tenant context required for write action");
  }
  if (ctx.impersonating) {
    throw readOnlyError("Read-only session: actions are blocked while impersonating");
  }
}
