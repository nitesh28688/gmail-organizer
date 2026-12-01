import { assertWritableRequest, isReadOnlyError, withTenantSession } from "../../../../lib/tenant.js";
import { getGmailClient } from "../../../../lib/gmail.js";
import { NextResponse } from "next/server";

export async function POST(request) {
  return withTenantSession(async (session) => {
    try {
      assertWritableRequest();
      const { labelId, accountId } = await request.json();
      if (!labelId) return NextResponse.json({ error: "labelId required" }, { status: 400 });

      const gmail = await getGmailClient(session.user.id, accountId);
      let deleted = 0;
      let pageToken = null;

      do {
        const res = await gmail.users.messages.list({
          userId: "me",
          labelIds: [labelId],
          maxResults: 1000,
          ...(pageToken && { pageToken }),
        });

        const messages = res.data.messages || [];
        if (messages.length > 0) {
          await gmail.users.messages.batchModify({
            userId: "me",
            requestBody: {
              ids: messages.map((m) => m.id),
              addLabelIds: ["TRASH"],
              removeLabelIds: ["INBOX"],
            },
          });
          deleted += messages.length;
        }
        pageToken = res.data.nextPageToken || null;
      } while (pageToken);

      return NextResponse.json({ success: true, deleted });
    } catch (error) {
      if (isReadOnlyError(error)) {
        return NextResponse.json({ error: "Read-only session" }, { status: 403 });
      }
      console.error("Delete by label error:", error?.message || "unknown error");
      return NextResponse.json({ error: "Request failed" }, { status: 500 });
    }
  });
}
