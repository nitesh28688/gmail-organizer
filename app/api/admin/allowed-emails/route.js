import { NextResponse } from "next/server";
import { systemPrisma, withTenantSession } from "../../../../lib/tenant.js";
import { isOwnerEmail } from "../../../../lib/owner.js";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function envEmails() {
  return (process.env.ALLOWED_EMAILS || "")
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
}

async function ownerOnly(handler) {
  return withTenantSession(async (session) => {
    if (!isOwnerEmail(session.user.email)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return handler(session);
  });
}

function normalizeEmail(value) {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  return email.length <= 254 && EMAIL_RE.test(email) ? email : null;
}

export async function GET() {
  return ownerOnly(async () => {
    try {
      const rows = await systemPrisma.allowedEmail.findMany({
        where: { active: true },
        select: { email: true, createdAt: true, createdBy: true },
        orderBy: { email: "asc" },
      });
      const env = new Set(envEmails());
      const merged = new Map();
      for (const email of env) {
        merged.set(email, { email, source: "env", createdAt: null, createdBy: null });
      }
      for (const row of rows) {
        if (!merged.has(row.email)) {
          merged.set(row.email, { ...row, source: "database" });
        }
      }
      return NextResponse.json({ allowedEmails: [...merged.values()] });
    } catch (error) {
      console.error("Allowlist list failed:", error?.message || "unknown error");
      return NextResponse.json({ error: "Failed to load allowlist" }, { status: 500 });
    }
  });
}

export async function POST(request) {
  return ownerOnly(async (session) => {
    let body;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    }
    const email = normalizeEmail(body?.email);
    if (!email) return NextResponse.json({ error: "Valid email required" }, { status: 400 });

    try {
      await systemPrisma.allowedEmail.upsert({
        where: { email },
        create: { email, active: true, createdBy: session.user.email || null },
        update: { active: true },
      });
      return NextResponse.json({ ok: true, email, source: "database" }, { status: 201 });
    } catch (error) {
      console.error("Allowlist add failed:", error?.message || "unknown error");
      return NextResponse.json({ error: "Failed to add email" }, { status: 500 });
    }
  });
}

export async function DELETE(request) {
  return ownerOnly(async () => {
    let body;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    }
    const email = normalizeEmail(body?.email);
    if (!email) return NextResponse.json({ error: "Valid email required" }, { status: 400 });
    if (envEmails().includes(email)) {
      return NextResponse.json({ error: "Env-managed; remove from ALLOWED_EMAILS on the box" }, { status: 400 });
    }

    try {
      await systemPrisma.allowedEmail.updateMany({
        where: { email, active: true },
        data: { active: false },
      });
      return NextResponse.json({ ok: true, email });
    } catch (error) {
      console.error("Allowlist remove failed:", error?.message || "unknown error");
      return NextResponse.json({ error: "Failed to remove email" }, { status: 500 });
    }
  });
}
