import { NextResponse } from "next/server";
import { runWithTenant, systemPrisma, tenantPrisma } from "../../../lib/tenant.js";
import { sendEmail, unsnoozeMessages, getGmailClient } from "../../../lib/gmail.js";
import { verifyCronAuthorization } from "../../../lib/webhook-auth.js";

export async function GET(request) {
  // Box cron is the only caller. Fail closed: no bypass in development,
  // and no "Bearer undefined" credential when CRON_SECRET is unset.
  if (!verifyCronAuthorization(request.headers.get("authorization"))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const now = new Date();

    const tasks = await systemPrisma.scheduledTask.findMany({
      where: { status: "PENDING", executeAt: { lte: now } },
      take: 50,
      orderBy: { executeAt: "asc" },
    });

    let processedTasks = 0;
    for (const task of tasks) {
      await runWithTenant(
        { tenantId: task.tenantId, userId: task.userId, impersonating: false, source: "cron" },
        async () => {
          // Atomic claim prevents a second cron run (or retry) from re-sending.
          const claim = await tenantPrisma.scheduledTask.updateMany({
            where: { id: task.id, status: "PENDING" },
            data: { status: "IN_PROGRESS" },
          });
          if (claim.count === 0) return;

          try {
            const payload = JSON.parse(task.payload);

            if (task.type === "SEND_LATER") {
              const { accountId, aliasId, ...emailData } = payload;
              await sendEmail(task.userId, accountId, { ...emailData, aliasId });
            } else if (task.type === "SNOOZE") {
              const { accountId, messageId } = payload;
              await unsnoozeMessages(task.userId, [{ id: messageId, accountId }]);
            }

            await tenantPrisma.scheduledTask.update({
              where: { id: task.id },
              data: { status: "DONE", attempts: { increment: 1 } },
            });
            processedTasks++;
          } catch (err) {
            console.error(`Task ${task.id} failed:`, err?.message || "unknown error");
            await tenantPrisma.scheduledTask.update({
              where: { id: task.id },
              data: {
                status: "FAILED",
                attempts: { increment: 1 },
                lastError: String(err?.message || "unknown error").slice(0, 500),
              },
            });
          }
        },
      );
    }

    let watchesRenewed = 0;
    if (process.env.PUBSUB_TOPIC_NAME) {
      const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
      const accountsToWatch = await systemPrisma.account.findMany({
        where: {
          provider: "google",
          AND: [
            {
              OR: [
                { access_token: { not: null } },
                { refresh_token: { not: null } },
              ],
            },
            {
              OR: [
                { gmailWatchExpiry: null },
                { gmailWatchExpiry: { lt: tomorrow } },
              ],
            },
          ],
        },
        take: 10,
      });

      for (const account of accountsToWatch) {
        await runWithTenant(
          { tenantId: account.tenantId, userId: account.userId, impersonating: false, source: "cron" },
          async () => {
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
              await tenantPrisma.account.update({
                where: { id: account.id },
                data: { gmailAddress: profileRes.data.emailAddress, gmailWatchExpiry: expiry },
              });
              watchesRenewed++;
            } catch (err) {
              console.error(`Watch renewal failed for account ${account.id}:`, err?.message || "unknown error");
            }
          },
        );
      }
    }

    return NextResponse.json({ success: true, processedTasks, watchesRenewed });
  } catch (error) {
    console.error("Cron Error:", error?.message || "unknown error");
    return NextResponse.json({ error: "Cron execution failed" }, { status: 500 });
  }
}
