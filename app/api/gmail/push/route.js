import { NextResponse } from "next/server";
import { systemPrisma as prisma } from "../../../../lib/tenant";
import { verifyPubsubAuthorization } from "../../../../lib/webhook-auth.js";

export async function POST(request) {
  // Pub/Sub push notifications mutate tenant state. Require a secret in the
  // subscription's push config (attributes or x-pubsub-secret header).
  if (!verifyPubsubAuthorization(request.headers.get("x-pubsub-secret"))) {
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
