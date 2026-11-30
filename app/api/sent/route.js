import { getServerSession } from "next-auth";
import { authOptions } from "../auth/[...nextauth]/route";
import { prisma } from "../../../lib/prisma";
import { NextResponse } from "next/server";

export async function GET(request) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const accountId = new URL(request.url).searchParams.get("accountId");
  if (!accountId) return NextResponse.json({ error: "accountId is required" }, { status: 400 });

  try {
    const account = await prisma.account.findFirst({
      where: { id: accountId, userId: session.user.id, provider: "google" },
      select: { id: true },
    });
    if (!account) return NextResponse.json({ error: "Account not found" }, { status: 404 });

    const messages = await prisma.sentMessage.findMany({
      where: { userId: session.user.id, accountId },
      orderBy: { createdAt: "desc" },
      take: 200,
    });

    const emails = messages.map((m) => ({
      id: m.id,
      threadId: m.id,
      from: m.fromAddress,
      to: m.to,
      subject: m.subject,
      snippet: m.body.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 220),
      date: m.createdAt.toISOString(),
      internalDate: m.createdAt.getTime(),
      accountId: m.accountId,
      isLocalSent: true,
    }));

    return NextResponse.json({ emails }, {
      headers: { "Cache-Control": "no-store, no-cache, must-revalidate" },
    });
  } catch (error) {
    console.error("Sent mail list failed:", error?.message || "unknown error");
    return NextResponse.json({ error: "Failed to load sent mail" }, { status: 500 });
  }
}
