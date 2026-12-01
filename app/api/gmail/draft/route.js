import { assertWritableRequest, isReadOnlyError, withTenantSession } from "../../../../lib/tenant.js";
import { getGmailClient, buildMime, resolveIdentity } from "../../../../lib/gmail.js";
import { NextResponse } from "next/server";

export async function POST(request) {
  return withTenantSession(async (session) => {
    try {
      assertWritableRequest();
      const payload = await request.json();
      if (Object.prototype.hasOwnProperty.call(payload, "from")) {
        return NextResponse.json({ error: "From is resolved from your verified alias" }, { status: 400 });
      }
      const { draftId, to, cc, bcc, subject, body, attachments, accountId, aliasId } = payload;
      if (!accountId) return NextResponse.json({ error: "accountId is required" }, { status: 400 });

      const identity = await resolveIdentity(session.user.id, accountId, aliasId);
      const mime = buildMime({
        fromAddress: identity.address,
        fromName: identity.displayName,
        replyTo: identity.replyToAddress,
        to, cc, bcc, subject, body, attachments,
        requireRecipients: false,
      });
      const gmail = await getGmailClient(session.user.id, accountId);

      if (draftId) {
        const res = await gmail.users.drafts.update({
          userId: "me",
          id: draftId,
          requestBody: { message: { raw: mime.raw } },
        });
        return NextResponse.json({ draftId: res.data.id });
      }
      const res = await gmail.users.drafts.create({
        userId: "me",
        requestBody: { message: { raw: mime.raw } },
      });
      return NextResponse.json({ draftId: res.data.id });
    } catch (error) {
      if (isReadOnlyError(error)) {
        return NextResponse.json({ error: "Read-only session" }, { status: 403 });
      }
      console.error("Draft Save Error:", error?.message || "unknown error");
      return NextResponse.json({ error: "Failed to save draft" }, { status: 500 });
    }
  });
}

export async function DELETE(request) {
  return withTenantSession(async (session) => {
    try {
      assertWritableRequest();
      const { draftId, accountId } = await request.json();
      if (!draftId || !accountId) {
        return NextResponse.json({ error: "draftId and accountId are required" }, { status: 400 });
      }
      const gmail = await getGmailClient(session.user.id, accountId);
      await gmail.users.drafts.delete({ userId: "me", id: draftId });
      return NextResponse.json({ success: true });
    } catch (error) {
      if (isReadOnlyError(error)) {
        return NextResponse.json({ error: "Read-only session" }, { status: 403 });
      }
      console.error("Draft Delete Error:", error?.message || "unknown error");
      return NextResponse.json({ error: "Failed to delete draft" }, { status: 500 });
    }
  });
}
