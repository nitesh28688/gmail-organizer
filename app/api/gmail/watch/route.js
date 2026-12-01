import { assertWritableRequest, isReadOnlyError, tenantPrisma as prisma, withTenantSession } from "../../../../lib/tenant.js";
import { getGmailClient } from "../../../../lib/gmail.js";
import { checkRateLimit } from "../../../../lib/rateLimit.js";
import { NextResponse } from "next/server";

export async function POST(request) {
  return withTenantSession(async (session) => {
    if (!(await checkRateLimit(`watch:${session.user.id}`, 10, 60_000))) {
      return NextResponse.json({ error: "Too many requests. Please wait a moment." }, { status: 429 });
    }

    const topicName = process.env.PUBSUB_TOPIC_NAME;
    if (!topicName) return NextResponse.json({ error: "PUBSUB_TOPIC_NAME not configured" }, { status: 500 });

    try {
      assertWritableRequest();
      const { accountId } = await request.json();
      const gmail = await getGmailClient(session.user.id, accountId);
      const profile = await gmail.users.getProfile({ userId: "me" });
      const emailAddress = profile.data.emailAddress;

      const res = await gmail.users.watch({
        userId: "me",
        requestBody: { topicName, labelIds: ["INBOX", "SENT"] },
      });

      const expiry = new Date();
      expiry.setDate(expiry.getDate() + 6);

      await prisma.account.update({
        where: { id: accountId },
        data: { gmailAddress: emailAddress, gmailWatchExpiry: expiry, gmailHistoryId: String(res.data.historyId) },
      });

      return NextResponse.json({ ok: true, emailAddress, historyId: res.data.historyId });
    } catch (error) {
      if (isReadOnlyError(error)) {
        return NextResponse.json({ error: "Read-only session" }, { status: 403 });
      }
      console.error("Watch setup failed:", error?.message || "unknown error");
      return NextResponse.json({ error: "Watch setup failed" }, { status: 500 });
    }
  });
}
