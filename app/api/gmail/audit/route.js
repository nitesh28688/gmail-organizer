import { isReadOnlyError, withTenantSession } from "../../../../lib/tenant.js";
import { NextResponse } from "next/server";
import { performAuditChunk } from "../../../../lib/gmail.js";
import { checkRateLimit } from "../../../../lib/rateLimit.js";

export async function POST(request) {
  return withTenantSession(async (session) => {
    if (!(await checkRateLimit(`audit:${session.user.id}`, 6, 60_000))) {
      return NextResponse.json({ error: "Too many requests. Please wait a moment." }, { status: 429 });
    }

    try {
      const { accountId, cursor } = await request.json();
      const result = await performAuditChunk(session.user.id, accountId, cursor ?? null);
      return NextResponse.json(result);
    } catch (error) {
      if (isReadOnlyError(error)) {
        return NextResponse.json({ error: "Read-only session" }, { status: 403 });
      }
      console.error("Audit chunk error:", error?.message || "unknown error");
      return NextResponse.json({ error: "Audit chunk failed" }, { status: 500 });
    }
  });
}
