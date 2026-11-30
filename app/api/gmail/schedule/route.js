import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "../../auth/[...nextauth]/route";
import { prisma } from "../../../../lib/prisma";
import { checkRateLimit } from "../../../../lib/rateLimit";

export async function POST(req) {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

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

    const task = await prisma.scheduledTask.create({
      data: {
        type: "SEND_LATER",
        executeAt: scheduledFor,
        payload: JSON.stringify({ accountId, aliasId, ...body }),
        userId: session.user.id,
      },
    });

    return NextResponse.json({ success: true, task });
  } catch (error) {
    console.error("Failed to schedule email:", error?.message || "unknown error");
    return NextResponse.json({ error: "Failed to schedule email" }, { status: 500 });
  }
}
