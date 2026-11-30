import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "../../auth/[...nextauth]/route";
import { encryptSecret } from "../../../../lib/smtp-crypto";
import { prisma } from "../../../../lib/prisma";

// TEMPORARY one-shot setup helper. Called from the Settings page while the
// owner is signed in; it reads a one-time secret from a POST body, validates
// it against Gmail SMTP, stores it encrypted, and returns only metadata.
// DELETE THIS ROUTE AFTER SETUP.
export async function POST(request) {
  const session = await getServerSession(authOptions);
  if (!session?.user || !session.user.email?.toLowerCase().includes("nanoliss")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { secret, label = "Gmail — nanoliss.in", host = "smtp.gmail.com", port = 465 } = await request.json();
    if (!secret || typeof secret !== "string") {
      return NextResponse.json({ error: "Missing secret" }, { status: 400 });
    }

    const nodemailer = (await import("nodemailer")).default;
    const transport = nodemailer.createTransport({
      host, port: Number(port), secure: Number(port) === 465,
      auth: { user: "nanoliss.in@gmail.com", pass: secret },
      connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 20000,
    });
    try {
      await transport.verify();
    } finally {
      transport.close();
    }

    const existing = await prisma.smtpCredential.findFirst({
      where: { userId: session.user.id, label, revokedAt: null },
      select: { id: true },
    });
    const data = {
      label, host, port: Number(port), secure: Number(port) === 465,
      authUser: "nanoliss.in@gmail.com",
      secretCiphertext: encryptSecret(secret),
      keyRef: "SMTP_CREDENTIAL_KEY (Vercel)",
    };
    const credential = existing
      ? await prisma.smtpCredential.update({ where: { id: existing.id }, data })
      : await prisma.smtpCredential.create({ data: { ...data, userId: session.user.id } });

    return NextResponse.json({ success: true, id: credential.id, label: credential.label });
  } catch (error) {
    console.error("SMTP setup failed:", error?.message || "unknown error");
    return NextResponse.json({ error: "Setup failed" }, { status: 500 });
  }
}
