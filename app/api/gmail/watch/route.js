import { getServerSession } from "next-auth";
import { authOptions } from "../../auth/[...nextauth]/route";
import { getGmailClient } from "../../../../lib/gmail";
import { prisma } from "../../../../lib/prisma";
import { checkRateLimit } from "../../../../lib/rateLimit";
import { NextResponse } from "next/server";

export async function POST(request) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  if (!(await checkRateLimit(`watch:${session.user.id}`, 10, 60_000))) {
    return NextResponse.json({ error: "Too many requests. Please wait a moment." }, { status: 429 });
  }

  const topicName = process.env.PUBSUB_TOPIC_NAME;
  if (!topicName) return NextResponse.json({ error: "PUBSUB_TOPIC_NAME not configured" }, { status: 500 });

  try {
    const { accountId } = await request.json();
    const gmail = await getGmailClient(session.user.id, accountId);
    const profile = await gmail.users.getProfile({ userId: "me" });
    const emailAddress = profile.data.emailAddress;

    const res = await gmail.users.watch({
      userId: "me",
      requestBody: { topicName, labelIds: ["INBOX", "SENT"] }
    });

    const expiry = new Date();
    expiry.setDate(expiry.getDate() + 6);

    await prisma.account.update({
      where: { id: accountId },
      data: { gmailAddress: emailAddress, gmailWatchExpiry: expiry, gmailHistoryId: String(res.data.historyId) }
    });

    return NextResponse.json({ ok: true, emailAddress, historyId: res.data.historyId });
  } catch (error) {
    console.error("Watch setup failed:", error?.message || "unknown error");
    return NextResponse.json({ error: "Watch setup failed" }, { status: 500 });
  }
}
