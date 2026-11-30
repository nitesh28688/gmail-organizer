import { getServerSession } from "next-auth";
import { authOptions } from "../auth/[...nextauth]/route";
import { getGmailClient, mapWithConcurrency } from "../../../lib/gmail";
import { NextResponse } from "next/server";

// Lightweight search used by the command palette: at most 8 metadata fetches,
// never the full 50-message inbox payload.
export async function GET(request) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const q = (searchParams.get("q") || "").trim().slice(0, 200);
  const accountId = searchParams.get("accountId") || null;
  if (q.length < 2) return NextResponse.json({ emails: [] });

  try {
    const gmail = await getGmailClient(session.user.id, accountId);
    const res = await gmail.users.messages.list({
      userId: "me",
      q,
      maxResults: 8,
      fields: "messages(id,threadId),nextPageToken",
    });
    const messages = res.data.messages || [];

    const emails = (await mapWithConcurrency(messages, 4, async (m) => {
      try {
        const msg = await gmail.users.messages.get({
          userId: "me",
          id: m.id,
          format: "metadata",
          metadataHeaders: ["From", "Subject", "Date"],
        });
        const headers = msg.data.payload?.headers || [];
        const getH = (name) => headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value || "";
        return {
          id: msg.data.id,
          threadId: msg.data.threadId,
          subject: getH("Subject") || "(No subject)",
          from: getH("From"),
          snippet: msg.data.snippet || "",
          internalDate: Number(msg.data.internalDate) || 0,
        };
      } catch {
        return null;
      }
    })).filter(Boolean);

    return NextResponse.json({ emails });
  } catch (error) {
    console.error("Search failed:", error?.message || "unknown error");
    return NextResponse.json({ emails: [], error: "Search unavailable" }, { status: 502 });
  }
}
