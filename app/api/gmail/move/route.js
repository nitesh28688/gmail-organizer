import { isReadOnlyError, withTenantSession } from "../../../../lib/tenant.js";
import { NextResponse } from "next/server";
import { moveMessages } from "../../../../lib/gmail.js";

export async function POST(req) {
  return withTenantSession(async (session) => {
    try {
      const { messages, labelId } = await req.json();
      if (!messages || !Array.isArray(messages) || !labelId) {
        return NextResponse.json({ error: "messages array and labelId are required" }, { status: 400 });
      }

      await moveMessages(session.user.id, messages, labelId);
      return NextResponse.json({ success: true });
    } catch (error) {
      if (isReadOnlyError(error)) {
        return NextResponse.json({ error: "Read-only session" }, { status: 403 });
      }
      console.error("Failed to move messages:", error?.message || "unknown error");
      return NextResponse.json({ error: "Request failed" }, { status: 500 });
    }
  });
}
