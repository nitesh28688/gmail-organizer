import { isReadOnlyError, tenantPrisma as prisma, withTenantSession } from "../../../../lib/tenant.js";
import { randomUUID } from "node:crypto";
import { sendEmail } from "../../../../lib/gmail.js";
import { checkRateLimit } from "../../../../lib/rateLimit.js";
import { NextResponse } from "next/server";

export async function POST(req) {
  return withTenantSession(async (session) => {
    if (!(await checkRateLimit(`send:${session.user.id}`, 20, 60_000))) {
      return NextResponse.json({ error: "Too many sends. Try again shortly." }, { status: 429 });
    }

    try {
      const payload = await req.json();
      if (Object.prototype.hasOwnProperty.call(payload, "from")) {
        return NextResponse.json({ error: "From is resolved from your verified alias" }, { status: 400 });
      }
      const { accountId, body, aliasId, ...restBody } = payload;
      if (!accountId) return NextResponse.json({ error: "accountId is required" }, { status: 400 });

      const trackingId = randomUUID();
      const origin = process.env.APP_URL || process.env.NEXTAUTH_URL || "http://localhost:3000";
      const trackingPixelUrl = `${origin}/api/track?id=${trackingId}`;
      const trackingPixelHtml = `<img src="${trackingPixelUrl}" width="1" height="1" style="display:none;" />`;

      const result = await sendEmail(session.user.id, accountId, {
        ...restBody,
        body: (body || "") + trackingPixelHtml,
        aliasId,
      });

      try {
        await prisma.emailTracking.create({
          data: {
            id: trackingId,
            messageId: result.id || trackingId,
            subject: restBody.subject || "(No Subject)",
            recipient: restBody.to || "",
            userId: session.user.id,
          },
        });
      } catch (dbErr) {
        console.error("Failed to store tracking info:", dbErr?.message || "unknown error");
      }

      return NextResponse.json({ success: true, result });
    } catch (error) {
      if (isReadOnlyError(error)) {
        return NextResponse.json({ error: "Read-only session" }, { status: 403 });
      }
      console.error("Failed to send email:", error?.message || "unknown error");
      return NextResponse.json({ error: "Failed to send email" }, { status: 500 });
    }
  });
}
