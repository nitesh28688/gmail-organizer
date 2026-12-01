import { withTenantSession } from "../../../../lib/tenant.js";
import { getConnectedAccounts } from "../../../../lib/gmail.js";
import { NextResponse } from "next/server";

export async function GET() {
  return withTenantSession(async (session) => {
    try {
      const accounts = await getConnectedAccounts(session.user.id);
      return NextResponse.json({ accounts, sessionEmail: session.user.email || null }, {
        headers: { "Cache-Control": "no-store, no-cache, must-revalidate" },
      });
    } catch (error) {
      console.error("Fetch Accounts Error:", error?.message || "unknown error");
      return NextResponse.json({ error: "Request failed" }, { status: 500 });
    }
  });
}
