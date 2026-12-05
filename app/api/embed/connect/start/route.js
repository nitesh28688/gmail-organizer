// POST /api/embed/connect/start — begin the embed Gmail-connect popup flow.
//
// Authenticated ONLY by a valid embed session: withTenantSession resolves the
// `x-lm-embed-session` header first (lib/tenant.js resolveContext), and this
// route additionally requires source === "embed" so a standalone NextAuth
// cookie alone can never mint a link state. Impersonating (support) sessions
// are refused via assertWritableRequest — connecting a mailbox is a write to
// the tenant's identity graph and must never happen under impersonation.
//
// Returns the Google authorization URL. The signed link state inside it
// (HMAC, EMBED_TOKEN_SECRET, kind-tagged, ≤10 min, single-use nonce) carries
// the derived tenantId/userId/email; the callback verifies it, because the
// popup's top-level navigation back to this origin carries no embed header.
// No token, code, or secret value is ever logged here.
import { NextResponse } from "next/server";
import {
  assertWritableRequest,
  isReadOnlyError,
  withTenantSession,
} from "../../../../../lib/tenant.js";
import { embedSecretConfigured, signEmbedConnectState } from "../../../../../lib/embed-token.js";
import {
  buildGoogleConnectUrl,
  connectRedirectUri,
  googleConnectScopes,
} from "../../../../../lib/embed-connect.js";

export async function POST(request) {
  if (!embedSecretConfigured()) {
    return NextResponse.json({ error: "Embed signing key is not configured" }, { status: 503 });
  }
  if (!process.env.GOOGLE_CLIENT_ID) {
    return NextResponse.json({ error: "Google sign-in is not configured" }, { status: 503 });
  }
  return withTenantSession(async (session) => {
    try {
      if (session.user.source !== "embed") {
        return NextResponse.json(
          { error: "Gmail connect is only available from the Linear Console embed" },
          { status: 403 },
        );
      }
      assertWritableRequest();
      const state = signEmbedConnectState({
        tenantId: session.user.tenantId,
        userId: session.user.id,
        email: session.user.email,
      });
      const url = buildGoogleConnectUrl({
        clientId: process.env.GOOGLE_CLIENT_ID,
        redirectUri: connectRedirectUri(request),
        state,
        scopes: googleConnectScopes(process.env.GMAIL_SENDAS_SCOPES),
      });
      return NextResponse.json({ url }, { headers: { "Cache-Control": "no-store" } });
    } catch (error) {
      if (isReadOnlyError(error)) {
        return NextResponse.json(
          { error: "Read-only session: connecting Gmail is blocked while impersonating" },
          { status: 403 },
        );
      }
      console.error("Embed connect start failed:", error?.message || "unknown error");
      return NextResponse.json({ error: "Could not start Gmail connect" }, { status: 500 });
    }
  });
}
