import { getServerSession } from "next-auth";
import { authOptions } from "../../../api/auth/[...nextauth]/route";
import { NextResponse } from "next/server";
import { prisma } from "../../../../lib/prisma";
import { getGmailClient } from "../../../../lib/gmail";

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const accounts = await prisma.account.findMany({
      where: { userId: session.user.id, provider: "google" },
    });

    let lastPushAt = null;
    for (const acc of accounts) {
      if (acc.gmailPushAt && (!lastPushAt || acc.gmailPushAt > lastPushAt)) {
        lastPushAt = acc.gmailPushAt;
      }

      // The Pub/Sub push subscription is not guaranteed to authenticate with
      // our webhook secret. Poll Gmail history once per account so the client
      // still learns about new mail without a manual refresh.
      if (!acc.gmailHistoryId) continue;
      try {
        const gmail = await getGmailClient(session.user.id, acc.id);
        const res = await gmail.users.history.list({
          userId: "me",
          startHistoryId: acc.gmailHistoryId,
          maxResults: 1,
          historyTypes: ["messageAdded"],
        });
        if (res.data.history?.length) {
          const now = new Date();
          await prisma.account.update({
            where: { id: acc.id },
            data: { gmailPushAt: now, gmailHistoryId: res.data.historyId || acc.gmailHistoryId },
          });
          lastPushAt = !lastPushAt || now > lastPushAt ? now : lastPushAt;
        }
      } catch (error) {
        console.error(`History check failed for account ${acc.id}:`, error?.message || "unknown error");
      }
    }

    return NextResponse.json({ lastPushAt }, {
      headers: { "Cache-Control": "no-store, no-cache, must-revalidate" },
    });
  } catch (error) {
    console.error("Ping Error:", error?.message || "unknown error");
    return NextResponse.json({ error: "Request failed" }, { status: 500 });
  }
}
