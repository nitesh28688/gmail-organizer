import { withTenantSession } from "../../../../lib/tenant.js";
import { getSidebarSpaces } from "../../../../lib/gmail.js";
import { NextResponse } from "next/server";

export async function GET(request) {
  return withTenantSession(async (session) => {
    const { searchParams } = new URL(request.url);
    const accountId = searchParams.get("accountId");

    try {
      const spaces = await getSidebarSpaces(session.user.id, accountId);
      return NextResponse.json({ spaces }, {
        headers: { "Cache-Control": "no-store, no-cache, must-revalidate" },
      });
    } catch (error) {
      console.error("Fetch Spaces Error:", error?.message || "unknown error");
      return NextResponse.json({ error: "Request failed" }, { status: 500 });
    }
  });
}
