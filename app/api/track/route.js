import { NextResponse } from "next/server";
import { prisma } from "../../../lib/prisma";

const TRANSPARENT_GIF = Buffer.from(
  "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7",
  "base64",
);

export async function GET(request) {
  const id = new URL(request.url).searchParams.get("id");

  if (id && /^[\w-]{20,60}$/.test(id)) {
    try {
      await prisma.emailTracking.update({
        where: { id },
        data: { opened: true, openedAt: new Date() },
      });
    } catch (error) {
      console.error("Failed to track email open:", error?.message || "unknown error");
    }
  }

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
