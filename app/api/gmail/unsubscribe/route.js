import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "../../auth/[...nextauth]/route";
import { isIP } from "node:net";
import { lookup } from "node:dns/promises";
import { sendEmail } from "../../../../lib/gmail";
import { checkRateLimit } from "../../../../lib/rateLimit";

function isPrivateIp(address) {
  if (address.includes(":")) {
    const lower = address.toLowerCase();
    if (lower === "::1" || lower === "::" || lower.startsWith("fc") ||
        lower.startsWith("fd") || lower.startsWith("fe8") || lower.startsWith("fe9") ||
        lower.startsWith("fea") || lower.startsWith("fab")) return true;
    const mapped = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    return mapped ? isPrivateIp(mapped[1]) : false;
  }
  const parts = address.split(".").map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b] = parts;
  return a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) ||
    (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19));
}

async function safeHttpsUrl(raw) {
  const url = new URL(raw);
  if (url.protocol !== "https:") throw new Error("Only https unsubscribe links are allowed");
  if (url.username || url.password) throw new Error("Credentials in unsubscribe links are not allowed");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host) && isPrivateIp(host)) throw new Error("Private network addresses are not allowed");
  const addresses = await lookup(host, { all: true });
  if (addresses.length === 0 || addresses.some((record) => isPrivateIp(record.address))) {
    throw new Error("Unsubscribe host resolves to a private network address");
  }
  return url.toString();
}

export async function POST(request) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  if (!(await checkRateLimit(`unsubscribe:${session.user.id}`, 10, 60_000))) {
    return NextResponse.json({ error: "Too many requests. Please wait a moment." }, { status: 429 });
  }

  try {
    const { url, accountId } = await request.json();
    if (!url || !accountId) return NextResponse.json({ error: "Missing parameters" }, { status: 400 });

    if (url.startsWith("mailto:")) {
      const emailAddress = url.slice(7).split("?")[0];
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(emailAddress)) {
        return NextResponse.json({ error: "Invalid unsubscribe address" }, { status: 400 });
      }
      // From is resolved server-side from the account's verified alias.
      await sendEmail(session.user.id, accountId, {
        to: emailAddress,
        subject: "Unsubscribe",
        body: "Please unsubscribe me from this list.",
      });
      return NextResponse.json({ success: true, method: "email" });
    }

    const safeUrl = await safeHttpsUrl(url);
    // Single request, no redirects, bounded time. Never chain POST -> GET:
    // that double-fires side effects on servers that accept the POST.
    await fetch(safeUrl, {
      method: "POST",
      redirect: "manual",
      signal: AbortSignal.timeout(8000),
      headers: { "User-Agent": "LinearMail-Unsubscribe/1.0" },
    });
    return NextResponse.json({ success: true, method: "http" });
  } catch (error) {
    console.error("Unsubscribe failed:", error?.message || "unknown error");
    return NextResponse.json({ error: "Failed to unsubscribe" }, { status: 400 });
  }
}
