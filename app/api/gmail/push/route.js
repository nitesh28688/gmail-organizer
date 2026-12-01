import { NextResponse } from "next/server";
import { createHash, timingSafeEqual } from "node:crypto";
import { systemPrisma as prisma } from "../../../../lib/tenant";

function isAuthorized(request) {
  const secret = process.env.PUBSUB_WEBHOOK_SECRET;
  if (!secret) return false;
  const header = request.headers.get("x-pubsub-secret") || "";
  const expected = createHash("sha256").update(secret).digest();
  const actual = createHash("sha256").update(header).digest();
  return timingSafeEqual(expected, actual);
}

export async function POST(request) {
  // Pub/Sub push notifications mutate tenant state. Require a secret in the
  // subscription's push config (attributes or x-pubsub-secret header).
  if (!isAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const encoded = body?.message?.data;
    if (!encoded) {
      return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
    }

    const payload = JSON.parse(Buffer.from(encoded, "base64").toString("utf-8"));
    const emailAddress = payload.emailAddress?.toLowerCase();
    const historyId = payload.historyId ? String(payload.historyId) : null;

    if (!emailAddress || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(emailAddress)) {
      return NextResponse.json({ error: "No valid email address in payload" }, { status: 400 });
    }

    await prisma.account.updateMany({
      where: { provider: "google", gmailAddress: emailAddress },
      data: {
        gmailPushAt: new Date(),
        ...(historyId && { gmailHistoryId: historyId }),
      },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[Pub/Sub Webhook] Error:", error?.message || "unknown error");
    // 500 so Pub/Sub retries a transient failure; 400s above are permanent.
    return NextResponse.json({ error: "Processing failed" }, { status: 500 });
  }
}
