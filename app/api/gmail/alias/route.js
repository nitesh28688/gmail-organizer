import { isReadOnlyError, tenantPrisma as prisma, withTenantSession } from "../../../../lib/tenant.js";
import { syncSendAsAliases } from "../../../../lib/gmail.js";
import { autoAliasRoute, getPlatformSesConfig, isGoogleHostedAddress, sesRoutableDomains, sesRoutingForAddress } from "../../../../lib/ses-smtp.js";
import { encryptSecret, hasSmtpCredentialKey } from "../../../../lib/smtp-crypto.js";
import { NextResponse } from "next/server";

const EMAIL_RE = /^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$/;

async function ownedAccount(userId, accountId) {
  return prisma.account.findFirst({
    where: { id: accountId, userId, provider: "google" },
    select: { id: true },
  });
}

function publicAlias(alias) {
  // Effective send path: an owned credential always wins; otherwise any
  // alias on an SES-routed domain sends via platform SES (even rows still
  // typed GMAIL_HOSTED — routing is decided at send time by domain).
  const via = alias.smtpCredentialId
    ? "SMTP"
    : getPlatformSesConfig() && sesRoutingForAddress(alias.sendAsEmail)
      ? "SES_PLATFORM"
      : alias.type;
  return {
    id: alias.id,
    email: alias.sendAsEmail,
    displayName: alias.displayName,
    replyToAddress: alias.replyToAddress,
    type: alias.type,
    via,
    verificationStatus: alias.verificationStatus,
    active: alias.active,
    smtpCredentialId: alias.smtpCredentialId,
    hasSmtpCredential: Boolean(alias.smtpCredentialId),
  };
}

/**
 * AUTO routing for alias creation (owner decision 2026-12-06 — creating
 * an alias is just an address + a display name) lives in
 * lib/ses-smtp.js `autoAliasRoute`: Gmail → Google-hosted, SES-verified
 * domain → platform SES (no credential), anything else → caller supplies
 * an SMTP credential (saved one or an inline app password below).
 */
async function createInlineCredential(userId, accountId, smtp) {
  if (!hasSmtpCredentialKey()) {
    throw new Error("SMTP_CREDENTIAL_KEY is not configured on the server");
  }
  const { host, authUser, secret } = smtp || {};
  const portNumber = Number(smtp?.port || 465);
  if (!host || !authUser || !secret) {
    throw new Error("Enter the mailbox app password (and SMTP host) to connect this alias");
  }
  if (/[\r\n]/.test(`${host}${authUser}`)) throw new Error("Invalid characters in SMTP fields");
  if (!Number.isInteger(portNumber) || portNumber < 1 || portNumber > 65535) {
    throw new Error("Invalid SMTP port");
  }
  return prisma.smtpCredential.create({
    data: {
      userId,
      accountId: accountId || null,
      label: smtp.label || `${host} — ${authUser}`,
      host,
      port: portNumber,
      secure: smtp.secure !== false,
      authUser,
      secretCiphertext: encryptSecret(secret),
      keyRef: "SMTP_CREDENTIAL_KEY (environment)",
    },
  });
}

export async function GET(request) {
  return withTenantSession(async (session) => {
    const accountId = new URL(request.url).searchParams.get("accountId");
    if (!accountId) return NextResponse.json({ error: "accountId is required" }, { status: 400 });

    try {
      if (!(await ownedAccount(session.user.id, accountId))) {
        return NextResponse.json({ error: "Account not found" }, { status: 404 });
      }

      // One-time import from Gmail send-as while the API still exists. Skip
      // writes during read-only impersonation sessions.
      let importError = null;
      const existing = await prisma.alias.count({ where: { userId: session.user.id, accountId } });
      if (existing === 0 && !session.user.impersonating) {
        try {
          await syncSendAsAliases(session.user.id, accountId);
        } catch (error) {
          const message = String(error?.message || "unknown error");
          importError = /insufficient_scope|403|quota/i.test(message)
            ? "Needs reconnection with alias scope"
            : "Gmail alias import failed";
          console.error("Alias seed failed:", message);
        }
      }

      const aliases = await prisma.alias.findMany({
        where: { userId: session.user.id, accountId, active: true },
        orderBy: { createdAt: "asc" },
      });
      return NextResponse.json({ aliases: aliases.map(publicAlias), importError, sesPlatformConfigured: Boolean(getPlatformSesConfig()), sesDomains: sesRoutableDomains() });
    } catch (error) {
      console.error("Get Aliases Error:", error?.message || "unknown error");
      return NextResponse.json({ error: "Failed to load aliases" }, { status: 500 });
    }
  });
}

export async function POST(request) {
  return withTenantSession(async (session) => {
    try {
      const body = await request.json();
      const { accountId, email, displayName } = body;
      let { type = "AUTO", smtpCredentialId = null } = body;
      if (!accountId || !email || !EMAIL_RE.test(email)) {
        return NextResponse.json({ error: "A valid accountId and email are required" }, { status: 400 });
      }
      // AUTO (the simple path): the server picks the send route from the
      // address itself — Gmail addresses stay Google-hosted, verified
      // storefront domains get platform SES with no credential to manage.
      // Any other free mailbox (Outlook, Yahoo, ...) connects with an
      // inline SMTP app password, saved encrypted and linked in the same
      // call — no separate credential step.
      if (type === "AUTO") {
        const routed = autoAliasRoute(email);
        if (routed) {
          type = routed.type;
          smtpCredentialId = routed.smtpCredentialId;
        } else if (body.smtp?.secret) {
          if (!(await ownedAccount(session.user.id, accountId))) {
            return NextResponse.json({ error: "Account not found" }, { status: 404 });
          }
          const credential = await createInlineCredential(session.user.id, accountId, body.smtp);
          type = "SMTP";
          smtpCredentialId = credential.id;
        } else if (!smtpCredentialId) {
          return NextResponse.json({ error: "This domain isn't SES-verified yet. Add the mailbox app password to connect it, pick a saved SMTP credential, or ask the operator to verify the domain in SES first." }, { status: 400 });
        } else {
          type = "SMTP";
        }
      } else if (type === "SMTP" && !smtpCredentialId && body.smtp?.secret) {
        if (!(await ownedAccount(session.user.id, accountId))) {
          return NextResponse.json({ error: "Account not found" }, { status: 404 });
        }
        const credential = await createInlineCredential(session.user.id, accountId, body.smtp);
        smtpCredentialId = credential.id;
      }
      if (!["GMAIL_HOSTED", "SMTP"].includes(type)) {
        return NextResponse.json({ error: "Invalid alias type" }, { status: 400 });
      }
      if (!(await ownedAccount(session.user.id, accountId))) {
        return NextResponse.json({ error: "Account not found" }, { status: 404 });
      }

      // Platform SES (SMTP with no own credential) can never send as a
      // Google-hosted address — those stay on the Gmail API path.
      if (type === "SMTP" && !smtpCredentialId && isGoogleHostedAddress(email)) {
        return NextResponse.json({ error: "Google-hosted Gmail addresses must use the Google-hosted Gmail path, not SES SMTP" }, { status: 400 });
      }

      if (smtpCredentialId) {
        const credential = await prisma.smtpCredential.findFirst({
          where: { id: smtpCredentialId, userId: session.user.id, ...(accountId ? { accountId } : {}), revokedAt: null },
          select: { id: true },
        });
        if (!credential) return NextResponse.json({ error: "SMTP credential not found" }, { status: 404 });
      }

      const data = { displayName: displayName || null, type, smtpCredentialId, active: true };
      const existing = await prisma.alias.findFirst({
        where: { accountId, sendAsEmail: email },
        select: { id: true },
      });
      const alias = existing
        ? await prisma.alias.update({ where: { id: existing.id }, data })
        : await prisma.alias.create({
            data: {
              userId: session.user.id,
              accountId,
              sendAsEmail: email,
              replyToAddress: null,
              ...data,
            },
          });
      return NextResponse.json({ success: true, alias: publicAlias(alias) });
    } catch (error) {
      if (isReadOnlyError(error)) {
        return NextResponse.json({ error: "Read-only session" }, { status: 403 });
      }
      const message = String(error?.message || "unknown error");
      console.error("Add Alias Error:", message);
      // Inline-credential validation problems are the user's to fix — say so.
      if (/app password|Invalid|not configured/i.test(message)) {
        return NextResponse.json({ error: message }, { status: 400 });
      }
      return NextResponse.json({ error: "Failed to save alias" }, { status: 500 });
    }
  });
}

/**
 * Re-link an existing alias: switch its send path between Google-hosted,
 * an owned SMTP credential, or the platform Amazon SES credential
 * (SMTP type with smtpCredentialId omitted/null).
 */
export async function PATCH(request) {
  return withTenantSession(async (session) => {
    try {
      const { aliasId, type, smtpCredentialId = null, displayName, active } = await request.json();
      if (!aliasId) return NextResponse.json({ error: "aliasId is required" }, { status: 400 });
      if (type !== undefined && !["AUTO", "GMAIL_HOSTED", "SMTP"].includes(type)) {
        return NextResponse.json({ error: "Invalid alias type" }, { status: 400 });
      }
      if (displayName !== undefined && /[\r\n]/.test(String(displayName || ""))) {
        return NextResponse.json({ error: "Invalid characters in displayName" }, { status: 400 });
      }

      const existing = await prisma.alias.findFirst({
        where: { id: aliasId, userId: session.user.id },
        select: { id: true, accountId: true, sendAsEmail: true, type: true },
      });
      if (!existing) return NextResponse.json({ error: "Alias not found" }, { status: 404 });

      // AUTO resolves from the alias's own address (same rule as create).
      let effectiveType = type ?? existing.type;
      let effectiveCredentialId = smtpCredentialId;
      if (type === "AUTO") {
        const routed = autoAliasRoute(existing.sendAsEmail);
        if (!routed) {
          return NextResponse.json({ error: "This domain isn't SES-verified yet. Pick an SMTP credential for this alias, or ask the operator to verify the domain in SES first." }, { status: 400 });
        }
        effectiveType = routed.type;
        effectiveCredentialId = routed.smtpCredentialId;
      }

      const routeTouched = type !== undefined || smtpCredentialId !== null;
      if (routeTouched && effectiveType === "SMTP" && !effectiveCredentialId && isGoogleHostedAddress(existing.sendAsEmail)) {
        return NextResponse.json({ error: "Google-hosted Gmail addresses must use the Google-hosted Gmail path, not SES SMTP" }, { status: 400 });
      }

      if (routeTouched && effectiveType === "SMTP" && effectiveCredentialId) {
        const credential = await prisma.smtpCredential.findFirst({
          where: {
            id: effectiveCredentialId,
            userId: session.user.id,
            ...(existing.accountId ? { accountId: existing.accountId } : {}),
            revokedAt: null,
          },
          select: { id: true },
        });
        if (!credential) return NextResponse.json({ error: "SMTP credential not found" }, { status: 404 });
      }

      const data = {};
      if (routeTouched) {
        data.type = effectiveType;
        data.smtpCredentialId = effectiveType === "SMTP" ? effectiveCredentialId : null;
      }
      if (displayName !== undefined) data.displayName = displayName || null;
      if (active !== undefined) data.active = Boolean(active);
      if (Object.keys(data).length === 0) {
        return NextResponse.json({ error: "Nothing to update" }, { status: 400 });
      }

      const alias = await prisma.alias.update({ where: { id: existing.id }, data });
      return NextResponse.json({ success: true, alias: publicAlias(alias) });
    } catch (error) {
      if (isReadOnlyError(error)) {
        return NextResponse.json({ error: "Read-only session" }, { status: 403 });
      }
      console.error("Update Alias Error:", error?.message || "unknown error");
      return NextResponse.json({ error: "Failed to update alias" }, { status: 500 });
    }
  });
}

export async function DELETE(request) {
  return withTenantSession(async (session) => {
    try {
      const { aliasId } = await request.json();
      if (!aliasId) return NextResponse.json({ error: "aliasId is required" }, { status: 400 });
      const result = await prisma.alias.updateMany({
        where: { id: aliasId, userId: session.user.id },
        data: { active: false },
      });
      if (result.count === 0) return NextResponse.json({ error: "Alias not found" }, { status: 404 });
      return NextResponse.json({ success: true });
    } catch (error) {
      if (isReadOnlyError(error)) {
        return NextResponse.json({ error: "Read-only session" }, { status: 403 });
      }
      console.error("Delete Alias Error:", error?.message || "unknown error");
      return NextResponse.json({ error: "Failed to delete alias" }, { status: 500 });
    }
  });
}
