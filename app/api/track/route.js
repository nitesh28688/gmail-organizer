import { NextResponse } from "next/server";
import { systemPrisma as prisma } from "../../../lib/tenant";
import { checkRateLimit } from "../../../lib/rateLimit";

const TRANSPARENT_GIF = Buffer.from(
  "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7",
  "base64",
);

function pixelResponse() {
  return new NextResponse(TRANSPARENT_GIF, {
    status: 200,
    headers: {
      "Content-Type": "image/gif",
      "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
      "Pragma": "no-cache",
      "Expires": "0",
    },
  });
}

function clientIp(request) {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0].trim();
    if (first) return first.slice(0, 64);
  }
  return (request.headers.get("x-real-ip") || "").trim().slice(0, 64) || null;
}

export async function GET(request) {
  const id = new URL(request.url).searchParams.get("id");
  const validId = typeof id === "string" && /^[\w-]{20,60}$/.test(id);

  // IP is preferred because tracking ids are caller-controlled and can be
  // rotated; fall back to the id only when no proxy IP header is available.
  const ip = clientIp(request);
  const rateKey = ip ? `track:ip:${ip}` : `track:id:${validId ? id : "anonymous"}`;
  if (!(await checkRateLimit(rateKey, 120, 60_000))) return pixelResponse();

  if (validId) {
    try {
      await prisma.emailTracking.update({
        where: { id },
        data: { opened: true, openedAt: new Date() },
      });
    } catch (error) {
      console.error("Failed to track email open:", error?.message || "unknown error");
    }
  }

  return pixelResponse();
}
