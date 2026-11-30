import { getServerSession } from "next-auth";
import { authOptions } from "../../../api/auth/[...nextauth]/route";
import { getGmailClient, mapWithConcurrency } from "../../../../lib/gmail";
import { NextResponse } from "next/server";

const cache = new Map();
const TTL_MS = 10 * 60 * 1000;

export async function GET(request) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const accountId = new URL(request.url).searchParams.get("accountId") || "default";
  const key = `${session.user.id}:${accountId}`;
  const cached = cache.get(key);
  if (cached && Date.now() - cached.at < TTL_MS) {
    return NextResponse.json({ contacts: cached.contacts });
  }

  try {
    const gmail = await getGmailClient(session.user.id, accountId === "default" ? null : accountId);

    // 30 recent sent messages are enough for autocomplete; the old 100 gets
    // fired concurrently and burned the Gmail per-user quota.
    const res = await gmail.users.messages.list({
      userId: "me",
      q: "in:sent",
      maxResults: 30,
      fields: "messages(id),nextPageToken",
    });

    const messages = res.data.messages || [];
    const contactMap = new Map();

    await mapWithConcurrency(messages, 4, async (m) => {
      try {
        const msg = await gmail.users.messages.get({
          userId: "me",
          id: m.id,
          format: "metadata",
          metadataHeaders: ["To", "From"],
        });
        const headers = msg.data.payload?.headers || [];
        const getH = (name) => headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value || "";

        [getH("To"), getH("From")].forEach((raw) => {
          if (!raw) return;
          raw.split(",").forEach((part) => {
            const value = part.trim();
            if (!value) return;
            const match = value.match(/^"?([^"<]+?)"?\s*<([^>]+)>$/);
            if (match) {
              const email = match[2].trim().toLowerCase();
              if (!contactMap.has(email)) contactMap.set(email, `${match[1].trim()} <${email}>`);
            } else if (value.includes("@")) {
              const email = value.toLowerCase();
              if (!contactMap.has(email)) contactMap.set(email, email);
            }
          });
        });
      } catch (error) {
        console.error("Contact metadata failed:", error?.message || "unknown error");
      }
    });

    const contacts = Array.from(contactMap.values());
    cache.set(key, { contacts, at: Date.now() });
    if (cache.size > 100) cache.delete(cache.keys().next().value);
    return NextResponse.json({ contacts });
  } catch (error) {
    console.error("Contacts error:", error?.message || "unknown error");
    // Return stale data if we have it; otherwise an empty list (not an error).
    return NextResponse.json({ contacts: cached?.contacts || [] });
  }
}
