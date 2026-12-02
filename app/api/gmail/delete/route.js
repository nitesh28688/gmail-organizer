import { isReadOnlyError, withTenantSession } from "../../../../lib/tenant.js";
import { trashMessages } from "../../../../lib/gmail.js";
import { NextResponse } from "next/server";

export async function POST(request) {
  return withTenantSession(async (session) => {
    try {
      const { messages } = await request.json();
      if (!messages || !Array.isArray(messages) || messages.length === 0) {
        return NextResponse.json({ error: "No messages provided" }, { status: 400 });
      }

      // `gmail.modify` cannot immediately/permanently delete messages bypassing
      // trash. Keep the legacy route name safe: `/api/gmail/delete` moves to
      // Trash; permanent deletion is not offered with `gmail.modify`.
      await trashMessages(session.user.id, messages);
      return NextResponse.json({ success: true, count: messages.length, permanentlyDeleted: false, trashed: true });
    } catch (error) {
      if (isReadOnlyError(error)) {
        return NextResponse.json({ error: "Read-only session" }, { status: 403 });
      }
      console.error("Move to trash error:", error?.message || "unknown error");
      return NextResponse.json({ error: "Request failed" }, { status: 500 });
    }
  });
}
