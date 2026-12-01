import { withTenantSession } from "../../../../lib/tenant.js";
import { getGmailClient } from "../../../../lib/gmail.js";
import { NextResponse } from "next/server";

export async function GET(request) {
  return withTenantSession(
    async (session) => {
      const url = new URL(request.url);
      const messageId = url.searchParams.get("messageId");
      const attachmentId = url.searchParams.get("id");
      const accountId = url.searchParams.get("accountId");

      if (!messageId || !attachmentId || !accountId) {
        return new NextResponse("Missing parameters", { status: 400 });
      }

      try {
        const gmail = await getGmailClient(session.user.id, accountId);
        const res = await gmail.users.messages.attachments.get({ userId: "me", messageId, id: attachmentId });
        const data = res.data.data;
        if (!data) return new NextResponse("Not Found", { status: 404 });

        const buffer = Buffer.from(data.replace(/-/g, "+").replace(/_/g, "/"), "base64");
        const safeName = (url.searchParams.get("filename") || "attachment")
          .split(/[\\/]/).pop()
          .replace(/[\r\n"]/g, "_")
          .slice(0, 180);
        const safeType = /^[\w.+-]+\/[\w.+-]+$/.test(url.searchParams.get("mimeType") || "")
          ? url.searchParams.get("mimeType")
          : "application/octet-stream";

        return new NextResponse(buffer, {
          headers: {
            "Content-Type": safeType,
            "Content-Disposition": `attachment; filename="${safeName}"`,
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "private, no-store",
          },
        });
      } catch (error) {
        console.error("Attachment fetch failed:", error?.message || "unknown error");
        return new NextResponse("Failed to fetch attachment", { status: 500 });
      }
    },
    { unauthorizedResponse: () => new NextResponse("Unauthorized", { status: 401 }) },
  );
}
