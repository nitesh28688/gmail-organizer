import { withTenantSession } from "../../../../lib/tenant.js";
import { getThread } from "../../../../lib/gmail.js";
import { NextResponse } from "next/server";

export async function GET(request) {
  return withTenantSession(async (session) => {
    const { searchParams } = new URL(request.url);
    const threadId = searchParams.get("threadId");
    const accountId = searchParams.get("accountId");

    if (!threadId) return NextResponse.json({ error: "Thread ID required" }, { status: 400 });
    if (!accountId) return NextResponse.json({ error: "Account ID required" }, { status: 400 });

    try {
      const threadMessages = await getThread(session.user.id, accountId, threadId);
      return NextResponse.json({ messages: threadMessages }, {
        headers: { "Cache-Control": "no-store, no-cache, must-revalidate" },
      });
    } catch (error) {
      console.error("Fetch Thread Error:", error?.message || "unknown error");
      return NextResponse.json({ error: "Request failed" }, { status: 500 });
    }
  });
}
