import { isReadOnlyError, tenantPrisma as prisma, withTenantSession } from "../../../../lib/tenant.js";
import { checkRateLimit } from "../../../../lib/rateLimit.js";
import { NextResponse } from "next/server";

export async function GET() {
  return withTenantSession(async (session) => {
    if (!(await checkRateLimit(`prefs-get:${session.user.id}`, 30, 60_000))) {
      return NextResponse.json({ error: "Too many requests" }, { status: 429 });
    }
    try {
      const user = await prisma.user.findUnique({
        where: { id: session.user.id },
        select: { smtpBccSelf: true },
      });
      return NextResponse.json({ smtpBccSelf: user?.smtpBccSelf ?? true });
    } catch (error) {
      console.error("Preferences load failed:", error?.message || "unknown error");
      return NextResponse.json({ error: "Request failed" }, { status: 500 });
    }
  });
}

export async function POST(request) {
  return withTenantSession(async (session) => {
    if (!(await checkRateLimit(`prefs-post:${session.user.id}`, 20, 60_000))) {
      return NextResponse.json({ error: "Too many requests" }, { status: 429 });
    }
    try {
      const { smtpBccSelf } = await request.json();
      if (typeof smtpBccSelf !== "boolean") {
        return NextResponse.json({ error: "smtpBccSelf must be boolean" }, { status: 400 });
      }
      await prisma.user.update({
        where: { id: session.user.id },
        data: { smtpBccSelf },
      });
      return NextResponse.json({ success: true, smtpBccSelf });
    } catch (error) {
      if (isReadOnlyError(error)) {
        return NextResponse.json({ error: "Read-only session" }, { status: 403 });
      }
      console.error("Preferences save failed:", error?.message || "unknown error");
      return NextResponse.json({ error: "Request failed" }, { status: 500 });
    }
  });
}
