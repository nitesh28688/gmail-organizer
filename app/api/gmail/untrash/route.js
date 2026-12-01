import { isReadOnlyError, withTenantSession } from "../../../../lib/tenant.js";
import { untrashMessages } from "../../../../lib/gmail.js";
import { NextResponse } from "next/server";

export async function POST(request) {
  return withTenantSession(async (session) => {
    try {
      const { messages } = await request.json();
      if (!messages || !Array.isArray(messages) || messages.length === 0) {
        return NextResponse.json({ error: "No messages provided" }, { status: 400 });
      }

      await untrashMessages(session.user.id, messages);
      return NextResponse.json({ success: true, count: messages.length });
    } catch (error) {
      if (isReadOnlyError(error)) {
        return NextResponse.json({ error: "Read-only session" }, { status: 403 });
      }
      console.error("Batch Untrash Error:", error?.message || "unknown error");
      return NextResponse.json({ error: "Request failed" }, { status: 500 });
    }
  });
}
