import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "../../auth/[...nextauth]/route";
import { encryptSecret } from "../../../../lib/smtp-crypto";
import { prisma } from "../../../../lib/prisma";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

// TEMPORARY one-shot setup. The owner placed the validated app password in a
// local temp file; this route reads it server-side, stores it encrypted and
// deletes the file. No secret crosses chat or the browser. DELETE AFTER USE.
export async function POST() {
  const session = await getServerSession(authOptions);
  if (!session?.user || !session.user.email?.toLowerCase().includes("nanoliss")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const file = path.join(os.tmpdir(), "smtp-seed.json");
  if (!fs.existsSync(file)) return NextResponse.json({ error: "No seed file" }, { status: 404 });

  try {
    const { secret } = JSON.parse(fs.readFileSync(file, "utf8"));
    fs.unlinkSync(file);
    if (!secret) return NextResponse.json({ error: "Empty secret" }, { status: 400 });

    const label = "Gmail — nanoliss.in";
    const data = {
      label, host: "smtp.gmail.com", port: 465, secure: true,
      authUser: "nanoliss.in@gmail.com",
      secretCiphertext: encryptSecret(secret),
      keyRef: "SMTP_CREDENTIAL_KEY",
    };
    const existing = await prisma.smtpCredential.findFirst({
      where: { userId: session.user.id, label, revokedAt: null }, select: { id: true },
    });
    const credential = existing
      ? await prisma.smtpCredential.update({ where: { id: existing.id }, data })
      : await prisma.smtpCredential.create({ data: { ...data, userId: session.user.id } });
    return NextResponse.json({ success: true, id: credential.id });
  } catch (error) {
    console.error("SMTP setup failed:", error?.message || "unknown error");
    return NextResponse.json({ error: "Setup failed" }, { status: 500 });
  }
}
