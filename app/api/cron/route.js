import { NextResponse } from "next/server";
import { createHash, timingSafeEqual } from "node:crypto";
import { systemPrisma as prisma, enterTenant, DEFAULT_TENANT_ID } from "../../../lib/tenant";
import { sendEmail, unsnoozeMessages, getGmailClient } from "../../../lib/gmail";

function isAuthorized(request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const header = request.headers.get("authorization") || "";
  const expected = createHash("sha256").update(`Bearer ${secret}`).digest();
  const actual = createHash("sha256").update(header).digest();
  return timingSafeEqual(expected, actual);
}

export async function GET(request) {
  // Vercel Cron is the only caller. Fail closed: no bypass in development,
  // and no "Bearer undefined" credential when CRON_SECRET is unset.
  if (!isAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Cron has no user session: run in the deterministic default tenant so RLS
  // and lib/gmail.js queries are scoped rather than failing closed.
  enterTenant({ tenantId: DEFAULT_TENANT_ID, impersonating: false, source: "cron" });

  try {
    const now = new Date();

    const tasks = await prisma.scheduledTask.findMany({
      where: { status: "PENDING", executeAt: { lte: now } },
      take: 50,
      orderBy: { executeAt: "asc" },
    });

    let processedTasks = 0;
    for (const task of tasks) {
      // Atomic claim prevents a second cron run (or retry) from re-sending.
      const claim = await prisma.scheduledTask.updateMany({
        where: { id: task.id, status: "PENDING" },
        data: { status: "IN_PROGRESS" },
      });
      if (claim.count === 0) continue;

      try {
        const payload = JSON.parse(task.payload);

        if (task.type === "SEND_LATER") {
          const { accountId, aliasId, ...emailData } = payload;
          await sendEmail(task.userId, accountId, { ...emailData, aliasId });
        } else if (task.type === "SNOOZE") {
          const { accountId, messageId } = payload;
          await unsnoozeMessages(task.userId, [{ id: messageId, accountId }]);
        }

        await prisma.scheduledTask.update({
          where: { id: task.id },
          data: { status: "DONE", attempts: { increment: 1 } },
        });
        processedTasks++;
      } catch (err) {
        console.error(`Task ${task.id} failed:`, err?.message || "unknown error");
        await prisma.scheduledTask.update({
          where: { id: task.id },
          data: {
            status: "FAILED",
            attempts: { increment: 1 },
            lastError: String(err?.message || "unknown error").slice(0, 500),
          },
        });
      }
    }

    let watchesRenewed = 0;
    if (process.env.PUBSUB_TOPIC_NAME) {
      const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
      const accountsToWatch = await prisma.account.findMany({
        where: {
          provider: "google",
          OR: [
            { gmailWatchExpiry: null },
            { gmailWatchExpiry: { lt: tomorrow } },
          ],
        },
        take: 10,
      });

      for (const account of accountsToWatch) {
        try {
          const gmail = await getGmailClient(account.userId, account.id);
          const profileRes = await gmail.users.getProfile({ userId: "me" });
          await gmail.users.watch({
            userId: "me",
            requestBody: {
              topicName: process.env.PUBSUB_TOPIC_NAME,
              labelIds: ["INBOX", "SENT"],
            },
          });
          const expiry = new Date(Date.now() + 6 * 24 * 60 * 60 * 1000);
          await prisma.account.update({
            where: { id: account.id },
            data: { gmailAddress: profileRes.data.emailAddress, gmailWatchExpiry: expiry },
          });
          watchesRenewed++;
        } catch (err) {
          console.error(`Watch renewal failed for account ${account.id}:`, err?.message || "unknown error");
        }
      }
    }

    return NextResponse.json({ success: true, processedTasks, watchesRenewed });
  } catch (error) {
    console.error("Cron Error:", error?.message || "unknown error");
    return NextResponse.json({ error: "Cron execution failed" }, { status: 500 });
  }
}
