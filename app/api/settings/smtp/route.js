import { isReadOnlyError, tenantPrisma as prisma, withTenantSession } from "../../../../lib/tenant.js";
import { encryptSecret, hasSmtpCredentialKey } from "../../../../lib/smtp-crypto.js";
import { NextResponse } from "next/server";

const ownerEmails = (process.env.OWNER_EMAILS || process.env.ALLOWED_EMAILS || "")
  .split(",")
  .map((value) => value.trim().toLowerCase())
  .filter(Boolean);

function isOwner(email) {
  if (!email) return false;
  if (ownerEmails.length === 0) return true; // single-user default; set OWNER_EMAILS in multi-user deploys
  return ownerEmails.includes(email.toLowerCase());
}

function publicCredential(credential) {
  return {
    id: credential.id,
    label: credential.label,
    host: credential.host,
    port: credential.port,
    secure: credential.secure,
    authUser: credential.authUser,
    keyRef: credential.keyRef,
    revokedAt: credential.revokedAt,
    lastUsedAt: credential.lastUsedAt,
  };
}

export async function GET() {
  return withTenantSession(async (session) => {
    if (!isOwner(session.user.email)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    try {
      const credentials = await prisma.smtpCredential.findMany({
        where: { userId: session.user.id, revokedAt: null },
        orderBy: { createdAt: "desc" },
      });
      return NextResponse.json({ credentials: credentials.map(publicCredential), keyConfigured: hasSmtpCredentialKey() });
    } catch (error) {
      console.error("SMTP credential list failed:", error?.message || "unknown error");
      return NextResponse.json({ error: "Failed to load credentials" }, { status: 500 });
    }
  });
}

export async function POST(request) {
  return withTenantSession(async (session) => {
    if (!isOwner(session.user.email)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!hasSmtpCredentialKey()) {
      return NextResponse.json({ error: "SMTP_CREDENTIAL_KEY is not configured" }, { status: 503 });
    }

    try {
      const { label, host, port, secure, authUser, secret, accountId, keyRef } = await request.json();
      if (!label || !host || !authUser || !secret) {
        return NextResponse.json({ error: "label, host, authUser and secret are required" }, { status: 400 });
      }
      if (/[\r\n]/.test(`${label}${host}${authUser}${keyRef || ""}`)) {
        return NextResponse.json({ error: "Invalid characters in credential fields" }, { status: 400 });
      }
      const portNumber = Number(port || 465);
      if (!Number.isInteger(portNumber) || portNumber < 1 || portNumber > 65535) {
        return NextResponse.json({ error: "Invalid port" }, { status: 400 });
      }

      if (accountId) {
        const account = await prisma.account.findFirst({
          where: { id: accountId, userId: session.user.id, provider: "google" },
          select: { id: true },
        });
        if (!account) return NextResponse.json({ error: "Account not found" }, { status: 404 });
      }

      const credential = await prisma.smtpCredential.create({
        data: {
          userId: session.user.id,
          accountId: accountId || null,
          label,
          host,
          port: portNumber,
          secure: secure !== false,
          authUser,
          secretCiphertext: encryptSecret(secret),
          keyRef: keyRef || "SMTP_CREDENTIAL_KEY (environment)",
        },
      });
      return NextResponse.json({ success: true, credential: publicCredential(credential) });
    } catch (error) {
      if (isReadOnlyError(error)) {
        return NextResponse.json({ error: "Read-only session" }, { status: 403 });
      }
      console.error("SMTP credential save failed:", error?.message || "unknown error");
      return NextResponse.json({ error: "Failed to save credential" }, { status: 500 });
    }
  });
}

export async function PATCH(request) {
  return withTenantSession(async (session) => {
    if (!isOwner(session.user.email)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!hasSmtpCredentialKey()) {
      return NextResponse.json({ error: "SMTP_CREDENTIAL_KEY is not configured" }, { status: 503 });
    }
    try {
      const { credentialId, label, host, port, secure, authUser, secret } = await request.json();
      if (!credentialId) return NextResponse.json({ error: "credentialId is required" }, { status: 400 });
      const existing = await prisma.smtpCredential.findFirst({
        where: { id: credentialId, userId: session.user.id, revokedAt: null },
      });
      if (!existing) return NextResponse.json({ error: "Credential not found" }, { status: 404 });
      if (label && /[\r\n]/.test(label)) return NextResponse.json({ error: "Invalid characters" }, { status: 400 });
      if (host && /[\r\n]/.test(host)) return NextResponse.json({ error: "Invalid characters" }, { status: 400 });
      if (authUser && /[\r\n]/.test(authUser)) return NextResponse.json({ error: "Invalid characters" }, { status: 400 });
      let portNumber = existing.port;
      if (port !== undefined) {
        portNumber = Number(port);
        if (!Number.isInteger(portNumber) || portNumber < 1 || portNumber > 65535) {
          return NextResponse.json({ error: "Invalid port" }, { status: 400 });
        }
      }
      const data = {};
      if (label) data.label = label;
      if (host) data.host = host;
      data.port = portNumber;
      if (secure !== undefined) data.secure = secure !== false;
      if (authUser) data.authUser = authUser;
      if (secret) data.secretCiphertext = encryptSecret(secret);
      const updated = await prisma.smtpCredential.update({
        where: { id: credentialId },
        data,
      });
      return NextResponse.json({ success: true, credential: publicCredential(updated) });
    } catch (error) {
      if (isReadOnlyError(error)) {
        return NextResponse.json({ error: "Read-only session" }, { status: 403 });
      }
      console.error("SMTP credential update failed:", error?.message || "unknown error");
      return NextResponse.json({ error: "Failed to update credential" }, { status: 500 });
    }
  });
}

export async function DELETE(request) {
  return withTenantSession(async (session) => {
    if (!isOwner(session.user.email)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    try {
      const { credentialId } = await request.json();
      if (!credentialId) return NextResponse.json({ error: "credentialId is required" }, { status: 400 });
      const result = await prisma.smtpCredential.updateMany({
        where: { id: credentialId, userId: session.user.id },
        data: { revokedAt: new Date() },
      });
      if (result.count === 0) return NextResponse.json({ error: "Credential not found" }, { status: 404 });
      await prisma.alias.updateMany({
        where: { smtpCredentialId: credentialId },
        data: { active: false },
      });
      return NextResponse.json({ success: true });
    } catch (error) {
      if (isReadOnlyError(error)) {
        return NextResponse.json({ error: "Read-only session" }, { status: 403 });
      }
      console.error("SMTP credential revoke failed:", error?.message || "unknown error");
      return NextResponse.json({ error: "Failed to revoke credential" }, { status: 500 });
    }
  });
}
