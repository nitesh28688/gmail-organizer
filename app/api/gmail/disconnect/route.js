import { isReadOnlyError, tenantPrisma as prisma, withTenantSession } from "../../../../lib/tenant.js";
import { NextResponse } from "next/server";

export async function DELETE(request) {
  return withTenantSession(async (session) => {
    try {
      const { accountId } = await request.json();
      if (!accountId) return NextResponse.json({ error: "accountId required" }, { status: 400 });

      const account = await prisma.account.findFirst({
        where: { id: accountId, userId: session.user.id },
      });
      if (!account) return NextResponse.json({ error: "Account not found" }, { status: 404 });

      await prisma.account.delete({ where: { id: accountId } });

      const remaining = await prisma.account.count({ where: { userId: session.user.id } });
      return NextResponse.json({ ok: true, remaining });
    } catch (error) {
      if (isReadOnlyError(error)) {
        return NextResponse.json({ error: "Read-only session" }, { status: 403 });
      }
      console.error("Disconnect Account Error:", error?.message || "unknown error");
      return NextResponse.json({ error: "Request failed" }, { status: 500 });
    }
  });
}
