import { isReadOnlyError, tenantPrisma as prisma, withTenantSession } from "../../../../lib/tenant.js";
import { checkRateLimit } from "../../../../lib/rateLimit.js";
import { NextResponse } from "next/server";

const TOO_MANY = () => NextResponse.json({ error: "Too many requests. Please wait a moment." }, { status: 429 });

export async function GET() {
  return withTenantSession(async (session) => {
    if (!(await checkRateLimit(`rules:${session.user.id}`, 60, 60_000))) return TOO_MANY();

    const rules = await prisma.auditRule.findMany({
      where: { userId: session.user.id },
      orderBy: { createdAt: "asc" },
    });
    return NextResponse.json({ rules });
  });
}

export async function POST(request) {
  return withTenantSession(async (session) => {
    if (!(await checkRateLimit(`rules:${session.user.id}`, 60, 60_000))) return TOO_MANY();

    try {
      const { name, query, labelName, archive = false, markRead = false } = await request.json();
      if (!name || !query || !labelName) {
        return NextResponse.json({ error: "name, query, and labelName are required" }, { status: 400 });
      }

      const rule = await prisma.auditRule.create({
        data: { name, query, labelName, archive, markRead, enabled: true, userId: session.user.id },
      });
      return NextResponse.json({ rule });
    } catch (error) {
      if (isReadOnlyError(error)) {
        return NextResponse.json({ error: "Read-only session" }, { status: 403 });
      }
      console.error("Create Rule Error:", error?.message || "unknown error");
      return NextResponse.json({ error: "Request failed" }, { status: 500 });
    }
  });
}

export async function PATCH(request) {
  return withTenantSession(async (session) => {
    if (!(await checkRateLimit(`rules:${session.user.id}`, 60, 60_000))) return TOO_MANY();

    try {
      const { id, enabled, name, query, labelName, archive, markRead } = await request.json();
      if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });

      const existing = await prisma.auditRule.findFirst({ where: { id, userId: session.user.id } });
      if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });

      const rule = await prisma.auditRule.update({
        where: { id },
        data: {
          ...(enabled !== undefined && { enabled }),
          ...(name !== undefined && { name }),
          ...(query !== undefined && { query }),
          ...(labelName !== undefined && { labelName }),
          ...(archive !== undefined && { archive }),
          ...(markRead !== undefined && { markRead }),
        },
      });
      return NextResponse.json({ rule });
    } catch (error) {
      if (isReadOnlyError(error)) {
        return NextResponse.json({ error: "Read-only session" }, { status: 403 });
      }
      console.error("Update Rule Error:", error?.message || "unknown error");
      return NextResponse.json({ error: "Request failed" }, { status: 500 });
    }
  });
}

export async function DELETE(request) {
  return withTenantSession(async (session) => {
    if (!(await checkRateLimit(`rules:${session.user.id}`, 60, 60_000))) return TOO_MANY();

    try {
      const { id } = await request.json();
      if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });

      const existing = await prisma.auditRule.findFirst({ where: { id, userId: session.user.id } });
      if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });

      await prisma.auditRule.delete({ where: { id } });
      return NextResponse.json({ success: true });
    } catch (error) {
      if (isReadOnlyError(error)) {
        return NextResponse.json({ error: "Read-only session" }, { status: 403 });
      }
      console.error("Delete Rule Error:", error?.message || "unknown error");
      return NextResponse.json({ error: "Request failed" }, { status: 500 });
    }
  });
}
