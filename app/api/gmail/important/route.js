import { assertWritableRequest, isReadOnlyError, withTenantSession } from "../../../../lib/tenant.js";
import { getGmailClient } from "../../../../lib/gmail.js";
import { NextResponse } from "next/server";

export async function POST(request) {
  return withTenantSession(async (session) => {
    try {
      assertWritableRequest();
      const { action, messages } = await request.json();
      if (!messages || !Array.isArray(messages) || messages.length === 0) {
        return NextResponse.json({ error: "No messages provided" }, { status: 400 });
      }

      const byAccount = {};
      for (const msg of messages) {
        if (!byAccount[msg.accountId]) byAccount[msg.accountId] = [];
        byAccount[msg.accountId].push(msg.id);
      }

      for (const [accountId, ids] of Object.entries(byAccount)) {
        const gmail = await getGmailClient(session.user.id, accountId);
        await gmail.users.messages.batchModify({
          userId: "me",
          requestBody: {
            ids,
            addLabelIds: action === "MARK" ? ["IMPORTANT"] : [],
            removeLabelIds: action === "UNMARK" ? ["IMPORTANT"] : [],
          },
        });
      }

      return NextResponse.json({ success: true });
    } catch (error) {
      if (isReadOnlyError(error)) {
        return NextResponse.json({ error: "Read-only session" }, { status: 403 });
      }
      console.error("Important Error:", error?.message || "unknown error");
      return NextResponse.json({ error: "Request failed" }, { status: 500 });
    }
  });
}
