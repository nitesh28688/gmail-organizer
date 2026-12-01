import { isReadOnlyError, tenantPrisma as prisma, withTenantSession } from "../../../../lib/tenant.js";
import { syncSendAsAliases } from "../../../../lib/gmail.js";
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
      return NextResponse.json({ aliases: aliases.map(publicAlias), importError });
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
