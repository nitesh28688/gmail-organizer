import { isReadOnlyError, tenantPrisma as prisma, withTenantSession } from "../../../../lib/tenant.js";
import { NextResponse } from "next/server";

export async function GET() {
  return withTenantSession(async (session) => {
    try {
      const user = await prisma.user.findUnique({ where: { id: session.user.id } });
      return NextResponse.json({ signature: user?.signature || "" });
    } catch (error) {
      console.error("Fetch Signature Error:", error?.message || "unknown error");
      return NextResponse.json({ error: "Request failed" }, { status: 500 });
    }
  });
}

export async function POST(req) {
  return withTenantSession(async (session) => {
    try {
      const { signature } = await req.json();

      await prisma.user.update({
        where: { id: session.user.id },
        data: { signature },
      });

      return NextResponse.json({ success: true, signature });
    } catch (error) {
      if (isReadOnlyError(error)) {
        return NextResponse.json({ error: "Read-only session" }, { status: 403 });
      }
      console.error("Update Signature Error:", error?.message || "unknown error");
      return NextResponse.json({ error: "Request failed" }, { status: 500 });
    }
  });
}
