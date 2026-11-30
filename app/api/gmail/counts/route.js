import { getServerSession } from "next-auth";
import { authOptions } from "../../../api/auth/[...nextauth]/route";
import { getGmailClient, mapWithConcurrency } from "../../../../lib/gmail";
import { NextResponse } from "next/server";

const LABEL_ID = {
  Inbox: "INBOX",
  Starred: "STARRED",
  Drafts: "DRAFT",
  Spam: "SPAM",
  Trash: "TRASH",
  "All Mail": "UNREAD",
};
const NO_BADGE = new Set(["Sent", "SMTP Sent"]);
const cache = new Map();
const TTL_MS = 30 * 1000;

export async function POST(request) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const { spaces, accountId } = await request.json();
    if (!Array.isArray(spaces)) {
      return NextResponse.json({ error: "Invalid spaces payload" }, { status: 400 });
    }

    const fresh = new URL(request.url).searchParams.get("fresh") === "1";
    const key = `${session.user.id}:${accountId || "default"}:${spaces.map((s) => s.name).join("|")}`;
    const cached = cache.get(key);
    if (!fresh && cached && Date.now() - cached.at < TTL_MS) {
      return NextResponse.json({ counts: cached.counts });
    }

    const gmail = await getGmailClient(session.user.id, accountId || null);
    const allSpaces = [];
    for (const space of spaces) {
      allSpaces.push(space);
      if (space.subSpaces) allSpaces.push(...space.subSpaces);
    }

    const entries = await mapWithConcurrency(allSpaces, 5, async (space) => {
      if (NO_BADGE.has(space.name)) return [space.name, 0];
      const labelId = LABEL_ID[space.name];
      try {
        if (labelId) {
          const res = await gmail.users.labels.get({ userId: "me", id: labelId });
          return [space.name, space.name === "Drafts" ? (res.data.threadsTotal || 0) : (res.data.messagesUnread || 0)];
        }
        if (space.labelId) {
          const res = await gmail.users.messages.list({
            userId: "me",
            labelIds: [space.labelId],
            q: "is:unread -in:trash",
            maxResults: 100,
            fields: "messages(id),nextPageToken",
          });
          return [space.name, res.data.nextPageToken ? "100+" : (res.data.messages?.length || 0)];
        }
        const q = space.name === "Drafts" ? space.query : `is:unread ${space.query || ""}`;
        const res = await gmail.users.messages.list({
          userId: "me",
          q,
          maxResults: 100,
          fields: "messages(id),nextPageToken",
        });
        return [space.name, res.data.nextPageToken ? "100+" : (res.data.messages?.length || 0)];
      } catch (error) {
        // A failed count is unknown, not zero — never show a false empty badge.
        console.error(`Count failed for ${space.name}:`, error?.message || "unknown error");
        return [space.name, null];
      }
    });

    const counts = Object.fromEntries(entries);
    cache.set(key, { counts, at: Date.now() });
    if (cache.size > 100) cache.delete(cache.keys().next().value);
    return NextResponse.json({ counts });
  } catch (error) {
    console.error("Counts API Error:", error?.message || "unknown error");
    return NextResponse.json({ error: "Request failed" }, { status: 500 });
  }
}
