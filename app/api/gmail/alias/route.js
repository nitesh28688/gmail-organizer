import { isReadOnlyError, tenantPrisma as prisma, withTenantSession } from "../../../../lib/tenant.js";
import { syncSendAsAliases } from "../../../../lib/gmail.js";
import { getPlatformSesConfig, isGoogleHostedAddress } from "../../../../lib/ses-smtp.js";
import { NextResponse } from "next/server";

const EMAIL_RE = /^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$/;

async function ownedAccount(userId, accountId) {
  return prisma.account.findFirst({
    where: { id: accountId, userId, provider: "google" },
    select: { id: true },
  });
}

function publicAlias(alias) {
  return {
    id: alias.id,
    email: alias.sendAsEmail,
    displayName: alias.displayName,
    replyToAddress: alias.replyToAddress,
    type: alias.type,
    // An SMTP alias with no credential of its own sends via the platform
    // Amazon SES credential from the server environment.
    via: alias.type === "SMTP" && !alias.smtpCredentialId ? "SES_PLATFORM" : alias.type,
    verificationStatus: alias.verificationStatus,
    active: alias.active,
    smtpCredentialId: alias.smtpCredentialId,
    hasSmtpCredential: Boolean(alias.smtpCredentialId),
  };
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
      return NextResponse.json({ aliases: aliases.map(publicAlias), importError, sesPlatformConfigured: Boolean(getPlatformSesConfig()) });
    } catch (error) {
      console.error("Get Aliases Error:", error?.message || "unknown error");
      return NextResponse.json({ error: "Failed to load aliases" }, { status: 500 });
    }
  });
}

export async function POST(request) {
  return withTenantSession(async (session) => {
    try {
      const { accountId, email, displayName, type = "GMAIL_HOSTED", smtpCredentialId = null } = await request.json();
      if (!accountId || !email || !EMAIL_RE.test(email)) {
        return NextResponse.json({ error: "A valid accountId and email are required" }, { status: 400 });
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
      console.error("Add Alias Error:", error?.message || "unknown error");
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
      if (type !== undefined && !["GMAIL_HOSTED", "SMTP"].includes(type)) {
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

      const routeTouched = type !== undefined || smtpCredentialId !== null;
      const effectiveType = type ?? existing.type;
      if (routeTouched && effectiveType === "SMTP" && !smtpCredentialId && isGoogleHostedAddress(existing.sendAsEmail)) {
        return NextResponse.json({ error: "Google-hosted Gmail addresses must use the Google-hosted Gmail path, not SES SMTP" }, { status: 400 });
      }

      if (routeTouched && effectiveType === "SMTP" && smtpCredentialId) {
        const credential = await prisma.smtpCredential.findFirst({
          where: {
            id: smtpCredentialId,
            userId: session.user.id,
            ...(existing.accountId ? { accountId: existing.accountId } : {}),
            revokedAt: null,
          },
          select: { id: true },
        });
        if (!credential) return NextResponse.json({ error: "SMTP credential not found" }, { status: 404 });
      }

      const data = {};
      if (type !== undefined) data.type = type;
      if (routeTouched) {
        data.smtpCredentialId = effectiveType === "SMTP" ? smtpCredentialId : null;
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
