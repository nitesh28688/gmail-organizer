// GET /api/embed/connect/callback — Google redirect target for the embed
// Gmail-connect popup. Registered redirect_uri on the Google OAuth client:
// <app origin>/api/embed/connect/callback.
//
// The popup arrives here by top-level navigation, so there is no embed
// session header: the signed, kind-tagged, single-use link state minted by
// POST /api/embed/connect/start is the authentication, and it names the
// derived embed tenant/user the new Account row belongs to. The nonce is
// consumed before the code exchange (a failed exchange means "start again",
// never "retry this link"). Nonce store: the in-process Map in
// lib/embed-token.js — correct for the single-instance pilot; running more
// than one instance would need a shared nonce store.
//
// Codes, state values, and issued tokens are never logged or echoed.
import { NextResponse } from "next/server";
import { google } from "googleapis";
import { googleAccountUpdateData } from "../../../../../lib/auth-account.js";
import {
  connectFailureHtml,
  connectRedirectUri,
  connectSuccessHtml,
} from "../../../../../lib/embed-connect.js";
import {
  consumeNonce,
  embedSecretConfigured,
  verifyEmbedConnectState,
} from "../../../../../lib/embed-token.js";
import { runWithTenant, systemPrisma, tenantPrisma } from "../../../../../lib/tenant.js";

function htmlResponse(html, status = 200) {
  return new NextResponse(html, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
    },
  });
}

const INVALID_LINK = "This connect link is invalid or has expired. Close this window, reopen Linear Mail, and try connecting again.";

export async function GET(request) {
  const { searchParams } = new URL(request.url);

  if (searchParams.get("error")) {
    return htmlResponse(connectFailureHtml("Google sign-in was cancelled or denied. Close this window and try connecting again."), 400);
  }
  const code = searchParams.get("code");
  const state = searchParams.get("state");
  if (!code || !state) return htmlResponse(connectFailureHtml(INVALID_LINK), 400);
  if (!embedSecretConfigured()) {
    return htmlResponse(connectFailureHtml("Gmail connect is not configured on this deployment."), 503);
  }

  const payload = verifyEmbedConnectState(state);
  if (!payload) return htmlResponse(connectFailureHtml(INVALID_LINK), 400);
  // Single use: mint exactly one Account write per link state, even if the
  // popup is refreshed or the callback URL is replayed.
  if (!consumeNonce(payload.nonce, payload.exp * 1000)) {
    return htmlResponse(connectFailureHtml(INVALID_LINK), 400);
  }

  if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
    return htmlResponse(connectFailureHtml("Gmail connect is not configured on this deployment."), 503);
  }

  // Stage-tagged diagnostics (2026-12-05): the generic failure page hid
  // WHICH step threw. Logs carry stage + Google's own OAuth error strings
  // (fixed vocab like invalid_grant) with any long/token-shaped value
  // redacted — never the code, state, or issued tokens.
  let stage = "token-exchange";
  try {
    const oauth2Client = new google.auth.OAuth2(
      process.env.GOOGLE_CLIENT_ID,
      process.env.GOOGLE_CLIENT_SECRET,
      connectRedirectUri(request),
    );
    const { tokens } = await oauth2Client.getToken(code);
    if (!tokens?.access_token && !tokens?.refresh_token) {
      throw new Error("Google returned no usable token");
    }
    oauth2Client.setCredentials(tokens);
    stage = "profile";
    const profileRes = await google.oauth2({ version: "v2", auth: oauth2Client }).userinfo.get();
    const profile = profileRes.data || {};
    // Google's v2 userinfo returns the account id as `id`, not OIDC's `sub`
    // (measured 2026-12-05: stage=profile threw on every connect). The
    // id_token claims from the token response itself are the fallback —
    // they arrived directly from Google's token endpoint over TLS.
    let idTokenClaims = {};
    if (tokens.id_token) {
      try {
        idTokenClaims = JSON.parse(Buffer.from(tokens.id_token.split(".")[1] || "", "base64url").toString("utf8"));
      } catch {
        idTokenClaims = {};
      }
    }
    const providerAccountId = String(profile.sub || profile.id || idTokenClaims.sub || "");
    const gmailAddress = String(profile.email || idTokenClaims.email || "").toLowerCase();
    if (!providerAccountId || !gmailAddress) {
      throw new Error("Google profile did not include an account id and email");
    }

    stage = "conflict-check";
    // providerAccountId is globally unique (@@unique([provider, providerAccountId])),
    // so the conflict check must run unscoped via systemPrisma: tenantPrisma's
    // user predicates would hide a row owned by a different user. Only
    // ownership ids are read here; nothing about the other user is exposed.
    const existing = await systemPrisma.account.findFirst({
      where: { provider: "google", providerAccountId },
      select: { id: true, userId: true, tenantId: true },
    });
    if (existing && (existing.userId !== payload.userId || existing.tenantId !== payload.tenantId)) {
      // Never steal a Gmail already linked to another Linear Mail user.
      return htmlResponse(connectFailureHtml("This Gmail is connected to another Linear Mail account"), 409);
    }

    const expiresAt = tokens.expiry_date
      ? Math.floor(tokens.expiry_date / 1000)
      : tokens.expires_in
        ? Math.floor(Date.now() / 1000) + Number(tokens.expires_in)
        : null;
    // Same persistence shape as standalone sign-in (lib/auth-account.js):
    // only present token fields are written, so a re-consent that omits an
    // optional token never wipes the stored one.
    const updateData = googleAccountUpdateData(
      {
        provider: "google",
        type: "oauth",
        scope: tokens.scope,
        access_token: tokens.access_token,
        refresh_token: tokens.refresh_token,
        token_type: tokens.token_type,
        id_token: tokens.id_token,
        expires_at: expiresAt,
        refresh_token_expires_in: tokens.refresh_token_expires_in,
      },
      { email: gmailAddress },
      { email: payload.email },
    );
    if (!updateData) throw new Error("Google token response could not be persisted");

    const ctx = {
      tenantId: payload.tenantId,
      userId: payload.userId,
      email: payload.email,
      impersonating: false,
      source: "embed",
    };
    stage = "persist";
    await runWithTenant(ctx, async () => {
      // The handshake normally provisioned this derived user already; create
      // it if a link outlived that row so the Account FK always resolves.
      const user = await tenantPrisma.user.findUnique({
        where: { id: payload.userId },
        select: { id: true },
      });
      if (!user) {
        try {
          await tenantPrisma.user.create({
            data: { id: payload.userId, email: payload.email, name: null },
          });
        } catch (error) {
          if (error?.code === "P2002") throw new Error("Email belongs to another user in this tenant");
          throw error;
        }
      }
      if (existing) {
        await tenantPrisma.account.update({ where: { id: existing.id }, data: updateData });
      } else {
        await tenantPrisma.account.create({
          data: {
            tenantId: payload.tenantId,
            userId: payload.userId,
            provider: "google",
            providerAccountId,
            ...updateData,
          },
        });
      }
    });

    return htmlResponse(connectSuccessHtml());
  } catch (error) {
    // Stage + sanitized OAuth/Prisma error detail only: Google's error
    // strings are fixed vocabulary (invalid_grant, invalid_client, ...);
    // anything long/token-shaped is redacted before it reaches the log, and
    // the authorization code/state are never part of an error message here.
    const oauthError = error?.response?.data?.error || error?.response?.data?.error_description || "";
    const raw = `${error?.code ?? ""} ${oauthError} ${error?.message ?? error?.name ?? ""}`.trim();
    const safe = raw
      .replace(/[A-Za-z0-9_\-]{24,}/g, "<long>")
      .replace(/(code|token|secret|state|password)\s*[:=]\s*\S+/gi, "$1=<redacted>")
      .slice(0, 240);
    console.error(`Embed connect callback failed stage=${stage} error=${safe || "unknown"}`);
    return htmlResponse(connectFailureHtml("Connecting Gmail failed. Close this window and try again from Linear Mail."), 500);
  }
}
