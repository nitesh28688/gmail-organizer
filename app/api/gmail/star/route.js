import { isReadOnlyError, withTenantSession } from "../../../../lib/tenant.js";
import { NextResponse } from "next/server";
import { starMessages, unstarMessages } from "../../../../lib/gmail.js";

export async function POST(req) {
  return withTenantSession(async (session) => {
    try {
      const { messages, action } = await req.json();
      if (!messages || !Array.isArray(messages)) {
        return NextResponse.json({ error: "messages array is required" }, { status: 400 });
      }

      if (action === "STAR") {
        await starMessages(session.user.id, messages);
      } else {
        await unstarMessages(session.user.id, messages);
      }

      return NextResponse.json({ success: true });
    } catch (error) {
      if (isReadOnlyError(error)) {
        return NextResponse.json({ error: "Read-only session" }, { status: 403 });
      }
      console.error("Failed to update star status:", error?.message || "unknown error");
      return NextResponse.json({ error: "Request failed" }, { status: 500 });
    }
  });
}
