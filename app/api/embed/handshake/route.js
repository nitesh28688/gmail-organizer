// Console → Linear Mail embed handshake. The parent token arrives by
// postMessage (never in a URL); the child exchanges it here once, which
// consumes its nonce and returns a short-lived scoped session token.
import { NextResponse } from "next/server";
import { createHash } from "node:crypto";
import {
  consumeNonce,
  embedSecretConfigured,
  signEmbedSession,
  verifyEmbedToken,
} from "../../../../lib/embed-token.js";
import { resolveEmbedParentOrigin } from "../../../../lib/embed-origins.mjs";
import {
  DEFAULT_TENANT_CLIENT_ID,
  runWithTenant,
  systemPrisma,
  tenantPrisma,
} from "../../../../lib/tenant.js";

function derivedId(prefix, value) {
  return `${prefix}${createHash("sha256").update(value).digest("hex").slice(0, 24)}`;
}

export async function POST(request) {
  if (!embedSecretConfigured()) {
    return NextResponse.json({ error: "Embed signing key is not configured" }, { status: 503 });
  }
  // Browsers never send the embedding parent's origin in `Origin` (forbidden
  // header — the request carries this app's own origin). The parent origin
  // arrives in `x-lm-embed-parent-origin`; the raw `Origin` header remains
  // the fallback for non-browser callers. See lib/embed-origins.mjs.
  if (!resolveEmbedParentOrigin(request.headers)) {
    return NextResponse.json({ error: "Origin not allowed" }, { status: 403 });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  const payload = verifyEmbedToken(body?.token);
  if (!payload) return NextResponse.json({ error: "Invalid or expired embed token" }, { status: 401 });

  // Single use: a replayed parent token must never mint a second session.
  if (!consumeNonce(payload.nonce, payload.exp * 1000)) {
    return NextResponse.json({ error: "Embed token already used" }, { status: 401 });
  }

  const clientId = payload.clientId === DEFAULT_TENANT_CLIENT_ID
    ? null
    : payload.clientId;
  const tenantId = clientId ? derivedId("tenant_", clientId) : "tenant_default";

  try {
    if (clientId) {
      await systemPrisma.tenant.upsert({
        where: { clientId },
        create: { id: tenantId, clientId },
        update: {},
      });
    }

    const userId = derivedId("u_", `${tenantId}|${payload.email}`);
    const ctx = {
      tenantId,
      userId,
      email: payload.email,
      impersonating: payload.impersonating,
      source: "embed",
    };

    // Bootstrap user provisioning runs inside the derived tenant+user scope
    // even when the resulting session is impersonated (read-only).
    await runWithTenant({ ...ctx, impersonating: false }, async () => {
      const existing = await tenantPrisma.user.findUnique({
        where: { id: userId },
        select: { id: true, email: true, tenantId: true },
      });
      if (existing) return;
      try {
        await tenantPrisma.user.create({
          data: { id: userId, email: payload.email, name: null },
        });
      } catch (error) {
        if (error?.code === "P2002") throw new Error("Email belongs to another user in this tenant");
        throw error;
      }
    });

    const sessionToken = signEmbedSession({
      tenantId,
      userId,
      email: payload.email,
      impersonating: payload.impersonating,
      exp: payload.exp,
    });
    return NextResponse.json({
      sessionToken,
      tenantId,
      userId,
      email: payload.email,
      impersonating: payload.impersonating,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Embed handshake failed:", error?.message || "unknown error");
    const message = String(error?.message || "");
    if (/another tenant/i.test(message)) {
      return NextResponse.json({ error: "Email belongs to another tenant" }, { status: 403 });
    }
    return NextResponse.json({ error: "Handshake failed" }, { status: 500 });
  }
}
