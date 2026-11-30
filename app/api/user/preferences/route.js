import { getServerSession } from "next-auth";
import { authOptions } from "../../auth/[...nextauth]/route";
import { prisma } from "../../../../lib/prisma";
import { checkRateLimit } from "../../../../lib/rateLimit";
import { NextResponse } from "next/server";

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!(await checkRateLimit(`prefs-get:${session.user.id}`, 30, 60_000))) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }
  try {
    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { smtpBccSelf: true },
    });
    return NextResponse.json({ smtpBccSelf: user?.smtpBccSelf ?? true });
  } catch (error) {
    console.error("Preferences load failed:", error?.message || "unknown error");
    return NextResponse.json({ error: "Request failed" }, { status: 500 });
  }
}

export async function POST(request) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!(await checkRateLimit(`prefs-post:${session.user.id}`, 20, 60_000))) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }
  try {
    const { smtpBccSelf } = await request.json();
    if (typeof smtpBccSelf !== "boolean") {
      return NextResponse.json({ error: "smtpBccSelf must be boolean" }, { status: 400 });
    }
    await prisma.user.update({
      where: { id: session.user.id },
      data: { smtpBccSelf },
    });
    return NextResponse.json({ success: true, smtpBccSelf });
  } catch (error) {
    console.error("Preferences save failed:", error?.message || "unknown error");
    return NextResponse.json({ error: "Request failed" }, { status: 500 });
  }
}
