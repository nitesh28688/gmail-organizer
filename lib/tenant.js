// Request-scoped tenant context. Every Prisma query in lib/ and app/api/ goes
// through `tenantPrisma`, which sets `app.current_tenant_id` with set_config
// inside a transaction so Postgres RLS scopes the query. No context = no rows
// (and no writes). Standalone users live in the deterministic default tenant.
import { AsyncLocalStorage } from "node:async_hooks";
import { prisma as basePrisma } from "./prisma.js";
import { verifyEmbedSession } from "./embed-token.js";

export const DEFAULT_TENANT_ID = "tenant_default";
export const DEFAULT_TENANT_CLIENT_ID = "standalone";
export const EMBED_SESSION_HEADER = "x-lm-embed-session";

const storage = new AsyncLocalStorage();

// Next.js can bundle lib/tenant.js into more than one server chunk; an
// AsyncLocalStorage instance in one chunk is not the same object as in another.
// Mirror the context on globalThis so every copy sees it in the same process.
const CTX_KEY = Symbol.for("linear-mail.tenant-context");
function currentCtx() {
  return storage.getStore() || globalThis[CTX_KEY] || null;
}
function setGlobalCtx(ctx) {
  globalThis[CTX_KEY] = ctx;
}

/** Models protected by the RLS policy added in 20261201020000_tenant_rls. */
export const TENANT_SCOPED_MODELS = Object.freeze([
  "Account", "Session", "User", "Label", "Filter", "Alias",
  "SmtpCredential", "EmailTracking", "AuditRule", "SentMessage",
  "RateLimitCounter", "ScheduledTask",
]);

const WHERE_METHODS = new Set([
  "findMany", "findFirst", "findFirstOrThrow", "count", "aggregate",
  "groupBy", "updateMany", "deleteMany",
]);
const WRITE_METHODS = new Set([
  "create", "createMany", "update", "updateMany", "upsert", "delete", "deleteMany",
]);

/**
 * Pure helper (unit-testable): adds the tenant predicate to every query that
 * accepts a `where`, and stamps `tenantId` on created rows. Unique-key
 * operations (findUnique/update/delete) are left intact because Prisma does
 * not allow extra keys there; RLS is the enforcing boundary for those.
 */
export function scopeQueryArgs(model, method, args, tenantId) {
  if (!TENANT_SCOPED_MODELS.includes(model) || !tenantId) return args;
  if (args == null) {
    return WHERE_METHODS.has(method) ? { where: { tenantId } } : args;
  }
  if (typeof args !== "object" || Array.isArray(args)) return args;
  const scoped = { ...args };
  if (WHERE_METHODS.has(method)) {
    scoped.where = { ...(scoped.where || {}), tenantId };
  } else if (method === "create" && scoped.data && !Array.isArray(scoped.data)) {
    scoped.data = { ...scoped.data, tenantId };
  } else if (method === "createMany" && scoped.data) {
    scoped.data = Array.isArray(scoped.data)
      ? scoped.data.map((row) => ({ ...row, tenantId }))
      : { ...scoped.data, tenantId };
  } else if (method === "upsert") {
    scoped.create = { ...(scoped.create || {}), tenantId };
  }
  return scoped;
}

/** Explicit app-level check; RLS remains the authoritative boundary. */
export function assertTenantOwned(ctx, row) {
  if (!ctx?.tenantId || !row || row.tenantId !== ctx.tenantId) {
    throw new Error("Cross-tenant access denied");
  }
  return row;
}

function assertWritable(ctx, method) {
  if (ctx?.impersonating && WRITE_METHODS.has(method)) {
    throw new Error("Read-only session: writes are blocked while impersonating");
  }
}

function createScopedPrisma(resolveContext) {
  const delegates = new Map();
  return new Proxy(basePrisma, {
    get(target, prop) {
      if (typeof prop !== "string") return Reflect.get(target, prop);
      if (prop.startsWith("$") || prop === "then") {
        const value = Reflect.get(target, prop);
        return typeof value === "function" ? value.bind(target) : value;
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
              const ctx = resolveContext();
              assertWritable(ctx, method);
              const tenantId = ctx.tenantId;
              const scopedArgs = scopeQueryArgs(prop, method, args[0], tenantId);
              const rest = args.slice(1);
              return target.$transaction(async (tx) => {
                await tx.$executeRaw`SELECT set_config('app.current_tenant_id', ${tenantId}, true)`;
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

/** Throws when no request context exists: queries must never run unscoped. */
export const tenantPrisma = createScopedPrisma(() => {
  const ctx = currentCtx();
  if (!ctx?.tenantId) throw new Error("Tenant context required for database access");
  return ctx;
});

/** Bootstrap access (auth adapter, tenant provisioning, system jobs). */
export const systemPrisma = createScopedPrisma(() => ({
  tenantId: DEFAULT_TENANT_ID,
  impersonating: false,
}));

export function currentTenant() {
  return currentCtx();
}

export function runWithTenant(ctx, fn) {
  if (!ctx?.tenantId) throw new Error("Tenant context required");
  setGlobalCtx(ctx);
  return storage.run(ctx, fn);
}

/** Adopts the context for the rest of the current async request chain. */
export function enterTenant(ctx) {
  if (!ctx?.tenantId) throw new Error("Tenant context required");
  setGlobalCtx(ctx);
  storage.enterWith(ctx);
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
  console.error("[tenant-debug] session", session?.user?.email || null, session?.user?.id || null);
  if (!session?.user?.id) return null;
  // Standalone users are in the default tenant; scope the bootstrap read too.
  const user = await systemPrisma.user.findUnique({
    where: { id: session.user.id },
    select: { tenantId: true, email: true },
  });
  if (!user) return null;
  console.error("[tenant-debug] user", user.email || null, session.user.id, user.tenantId || null);
  return {
    tenantId: user.tenantId || DEFAULT_TENANT_ID,
    userId: session.user.id,
    email: session.user.email || user.email,
    impersonating: false,
    source: "standalone",
  };
}

/**
 * Drop-in replacement for `getServerSession(authOptions)` in API routes.
 * Returns a session-shaped object or null; also installs the request-scoped
 * tenant context so lib/gmail.js queries are automatically scoped.
 */
export async function getTenantSession() {
  // Always re-resolve the real NextAuth session. Never return a cached/context
  // identity from a previous request; stale globals must not pick the user.
  const ctx = await resolveContext();
  if (!ctx) return null;
  enterTenant(ctx);
  return { user: { id: ctx.userId, email: ctx.email, tenantId: ctx.tenantId, impersonating: ctx.impersonating } };
}

/** Server-side write gate for non-Prisma side effects (Gmail/SMTP). */
export function assertWritableRequest() {
  const ctx = currentCtx();
  if (ctx?.impersonating) {
    throw new Error("Read-only session: actions are blocked while impersonating");
  }
}
