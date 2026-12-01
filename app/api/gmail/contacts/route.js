import { withTenantSession } from "../../../../lib/tenant.js";
import { getGmailClient, mapWithConcurrency } from "../../../../lib/gmail.js";
import { NextResponse } from "next/server";

const cache = new Map();
const TTL_MS = 10 * 60 * 1000;

export async function GET(request) {
  return withTenantSession(async (session) => {
    const accountId = new URL(request.url).searchParams.get("accountId") || "default";
    const key = `${session.user.id}:${accountId}`;
    const cached = cache.get(key);
    if (cached && Date.now() - cached.at < TTL_MS) {
      return NextResponse.json({ contacts: cached.contacts });
    }

    try {
      const gmail = await getGmailClient(session.user.id, accountId === "default" ? null : accountId);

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
      return NextResponse.json({ contacts: cached?.contacts || [] });
    }
  });
}
