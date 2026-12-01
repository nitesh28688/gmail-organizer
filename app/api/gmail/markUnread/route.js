import { isReadOnlyError, withTenantSession } from "../../../../lib/tenant.js";
import { markAsUnread } from "../../../../lib/gmail.js";
import { NextResponse } from "next/server";

export async function POST(request) {
  return withTenantSession(async (session) => {
    try {
      const { messages } = await request.json();
      if (!messages || !Array.isArray(messages) || messages.length === 0) {
        return NextResponse.json({ error: "Messages required" }, { status: 400 });
      }

      await markAsUnread(session.user.id, messages);
      return NextResponse.json({ success: true });
    } catch (error) {
      if (isReadOnlyError(error)) {
        return NextResponse.json({ error: "Read-only session" }, { status: 403 });
      }
      console.error("Mark Unread Error:", error?.message || "unknown error");
      return NextResponse.json({ error: "Request failed" }, { status: 500 });
    }
  });
}
