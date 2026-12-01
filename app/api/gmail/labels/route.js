import { assertWritableRequest, isReadOnlyError, withTenantSession } from "../../../../lib/tenant.js";
import { NextResponse } from "next/server";
import { getGmailClient } from "../../../../lib/gmail.js";

export async function GET(req) {
  return withTenantSession(async (session) => {
    const { searchParams } = new URL(req.url);
    const accountId = searchParams.get("accountId");
    if (!accountId) return NextResponse.json({ error: "Account ID required" }, { status: 400 });

    try {
      const gmail = await getGmailClient(session.user.id, accountId);
      const res = await gmail.users.labels.list({ userId: "me" });
      const userLabels = res.data.labels.filter((l) => l.type === "user");
      return NextResponse.json({ labels: userLabels });
    } catch (error) {
      console.error("Fetch Labels Error:", error?.message || "unknown error");
      return NextResponse.json({ error: "Request failed" }, { status: 500 });
    }
  });
}

export async function POST(req) {
  return withTenantSession(async (session) => {
    try {
      assertWritableRequest();
      const { accountId, name } = await req.json();
      if (!accountId || !name) return NextResponse.json({ error: "accountId and name are required" }, { status: 400 });

      const gmail = await getGmailClient(session.user.id, accountId);
      const res = await gmail.users.labels.create({
        userId: "me",
        requestBody: {
          name,
          labelListVisibility: "labelShow",
          messageListVisibility: "show",
        },
      });

      return NextResponse.json({ label: res.data });
    } catch (error) {
      if (isReadOnlyError(error)) {
        return NextResponse.json({ error: "Read-only session" }, { status: 403 });
      }
      console.error("Create Label Error:", error?.message || "unknown error");
      return NextResponse.json({ error: "Request failed" }, { status: 500 });
    }
  });
}
