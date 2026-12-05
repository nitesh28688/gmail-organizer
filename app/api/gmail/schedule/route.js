import { isReadOnlyError, tenantPrisma as prisma, withTenantSession } from "../../../../lib/tenant.js";
import { NextResponse } from "next/server";
import { checkRateLimit } from "../../../../lib/rateLimit.js";

/** Pending scheduled sends + snoozes for the Scheduled space (summaries
 *  only — never body/attachment payloads back to the browser). */
export async function GET(request) {
  return withTenantSession(async (session) => {
    try {
      const accountId = new URL(request.url).searchParams.get("accountId") || "";
      const rows = await prisma.scheduledTask.findMany({
        where: { userId: session.user.id, status: "PENDING" },
        orderBy: { executeAt: "asc" },
        take: 100,
      });
      const tasks = [];
      for (const row of rows) {
        let payload = {};
        try { payload = JSON.parse(row.payload); } catch { continue; }
        if (accountId && accountId !== "unified" && payload.accountId && payload.accountId !== accountId) continue;
        tasks.push({
          id: row.id,
          type: row.type,
          executeAt: row.executeAt,
          to: payload.to || null,
          subject: payload.subject || null,
          messageId: payload.messageId || null,
        });
      }
      return NextResponse.json({ tasks });
    } catch (error) {
      console.error("Failed to list scheduled tasks:", error?.message || "unknown error");
      return NextResponse.json({ error: "Failed to list scheduled messages" }, { status: 500 });
    }
  });
}

/** Cancel a pending task (Scheduled space). Only PENDING rows owned by the
 *  caller can cancel; the cron claims rows atomically, so a raced cancel
 *  loses cleanly with a 404 and the UI tells the user to refresh. */
export async function DELETE(req) {
  return withTenantSession(async (session) => {
    try {
      const { id } = await req.json().catch(() => ({}));
      if (!id || typeof id !== "string") {
        return NextResponse.json({ error: "Task id is required" }, { status: 400 });
      }
      const claimed = await prisma.scheduledTask.updateMany({
        where: { id, userId: session.user.id, status: "PENDING" },
        data: { status: "CANCELLED" },
      });
      if (claimed.count === 0) {
        return NextResponse.json({ error: "Task not found or already fired" }, { status: 404 });
      }
      return NextResponse.json({ success: true });
    } catch (error) {
      if (isReadOnlyError(error)) {
        return NextResponse.json({ error: "Read-only session" }, { status: 403 });
      }
      console.error("Failed to cancel scheduled task:", error?.message || "unknown error");
      return NextResponse.json({ error: "Failed to cancel scheduled message" }, { status: 500 });
    }
  });
}

export async function POST(req) {
  return withTenantSession(async (session) => {
    if (!(await checkRateLimit(`schedule:${session.user.id}`, 20, 60_000))) {
      return NextResponse.json({ error: "Too many scheduled emails. Try again shortly." }, { status: 429 });
    }

    try {
      const payload = await req.json();
      if (Object.prototype.hasOwnProperty.call(payload, "from")) {
        return NextResponse.json({ error: "From is resolved from your verified alias" }, { status: 400 });
      }
      const { accountId, executeAt, aliasId, ...body } = payload;
      if (!accountId || !executeAt) {
        return NextResponse.json({ error: "accountId and executeAt are required" }, { status: 400 });
      }

      // Clients send ISO-8601 with an explicit offset. A bare datetime-local
      // value is interpreted in Asia/Kolkata (the owner's timezone), not server UTC.
      let scheduledFor;
      if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(executeAt)) {
        scheduledFor = new Date(`${executeAt}:00+05:30`);
      } else {
        scheduledFor = new Date(executeAt);
      }
      if (Number.isNaN(scheduledFor.getTime()) || scheduledFor.getTime() <= Date.now()) {
        return NextResponse.json({ error: "executeAt must be a valid future time" }, { status: 400 });
      }

      const account = await prisma.account.findFirst({
        where: { id: accountId, userId: session.user.id, provider: "google" },
        select: { id: true },
      });
      if (!account) return NextResponse.json({ error: "Account not found" }, { status: 404 });

      // Snooze tasks MUST keep type "SNOOZE": the cron branches on task.type,
      // and hardcoding "SEND_LATER" here sent snoozed mail down the send path
      // (measured 2026-12-05 — the row's payload said SNOOZE, the column said
      // SEND_LATER, and the cron keyed on the column).
      const taskType = body.type === "SNOOZE" ? "SNOOZE" : "SEND_LATER";
      if (taskType === "SNOOZE" && !body.messageId) {
        return NextResponse.json({ error: "messageId is required to snooze" }, { status: 400 });
      }

      const task = await prisma.scheduledTask.create({
        data: {
          type: taskType,
          executeAt: scheduledFor,
          payload: JSON.stringify({ accountId, aliasId, ...body, type: taskType }),
          userId: session.user.id,
        },
      });

      return NextResponse.json({ success: true, task });
    } catch (error) {
      if (isReadOnlyError(error)) {
        return NextResponse.json({ error: "Read-only session" }, { status: 403 });
      }
      console.error("Failed to schedule email:", error?.message || "unknown error");
      return NextResponse.json({ error: "Failed to schedule email" }, { status: 500 });
    }
  });
}
