import { withTenantSession } from "../../../../lib/tenant.js";
import { fetchEmails } from "../../../../lib/gmail.js";
import { NextResponse } from "next/server";

export async function GET(request) {
  return withTenantSession(async (session) => {
    const { searchParams } = new URL(request.url);
    const q = searchParams.get("q") || "";
    const accountId = searchParams.get("accountId") || null;
    const pageToken = searchParams.get("pageToken") || null;

    try {
      const { emails, nextPageToken } = await fetchEmails(session.user.id, accountId, q, pageToken);
      return NextResponse.json({ emails, nextPageToken }, {
        headers: { "Cache-Control": "no-store, no-cache, must-revalidate" },
      });
    } catch (error) {
      console.error("Fetch Emails Error:", error?.message || "unknown error");
      return NextResponse.json({ error: "Request failed" }, { status: 500 });
    }
  });
}
