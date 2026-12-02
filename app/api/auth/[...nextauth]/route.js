import NextAuth from "next-auth"
import GoogleProvider from "next-auth/providers/google"
import { PrismaAdapter } from "@auth/prisma-adapter"
import { randomUUID } from "node:crypto"
import { googleAccountUpdateData } from "../../../../lib/auth-account.js"
import { DEFAULT_TENANT_CLIENT_ID, systemPrisma as prisma } from "../../../../lib/tenant"

function publicUrl() {
  const raw = process.env.APP_URL || process.env.NEXTAUTH_URL;
  if (raw) {
    if (/^https?:\/\//.test(raw)) return raw;
    const scheme = raw.includes("localhost") || raw.startsWith("127.0.0.1") ? "http" : "https";
    return `${scheme}://${raw.replace(/^\/+/, "")}`;
  }
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`;
  return "http://localhost:3000";
}

function ensureAuthUrl() {
  process.env.NEXTAUTH_URL = publicUrl();
}

ensureAuthUrl();

const allowlist = (value) =>
  (value || "")
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);

const allowedEmails = allowlist(process.env.ALLOWED_EMAILS);
const allowedDomains = allowlist(process.env.ALLOWED_EMAIL_DOMAINS);

function createStandaloneTenantAdapter(systemDb) {
  const base = PrismaAdapter(systemDb);
  return {
    ...base,
    async createUser({ id: _ignored, ...data }) {
      const suffix = randomUUID().replace(/-/g, "").slice(0, 20);
      const tenantId = `tenant_u_${suffix}`;
      const clientId = `${DEFAULT_TENANT_CLIENT_ID}:${suffix}`;
      return systemDb.$transaction(async (tx) => {
        await tx.tenant.create({
          data: { id: tenantId, clientId, name: data.email || "Standalone User" },
        });
        const clean = {};
        for (const [k, v] of Object.entries(data)) {
          if (v !== undefined) clean[k] = v;
        }
        return tx.user.create({
          data: { ...clean, tenantId },
        });
      });
    },
    async getUserByEmail(email) {
      if (!email) return null;
      return systemDb.user.findFirst({
        where: {
          email,
          tenant: {
            OR: [
              { clientId: DEFAULT_TENANT_CLIENT_ID },
              { clientId: { startsWith: `${DEFAULT_TENANT_CLIENT_ID}:` } },
            ],
          },
        },
      });
    },
    async linkAccount(data) {
      const user = await systemDb.user.findUnique({
        where: { id: data.userId },
        select: { tenantId: true },
      });
      if (!user) throw new Error("User not found while linking account");
      return systemDb.account.create({
        data: { ...data, tenantId: user.tenantId },
      });
    },
    async createSession(data) {
      const user = await systemDb.user.findUnique({
        where: { id: data.userId },
        select: { tenantId: true },
      });
      if (!user) throw new Error("User not found while creating session");
      const clean = {};
      for (const [k, v] of Object.entries(data)) {
        if (v !== undefined) clean[k] = v;
      }
      return systemDb.session.create({
        data: { ...clean, tenantId: user.tenantId },
      });
    },
  };
}

export const authOptions = {
  adapter: createStandaloneTenantAdapter(prisma),
  providers: [
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
      // Do NOT link a second Google account into an already-signed-in user.
      // Signing in with a different account starts a separate Linear Mail user;
      // linking accounts explicitly must not be implicit. Restrict who can sign
      // in with ALLOWED_EMAILS / ALLOWED_EMAIL_DOMAINS. (Previously true.)
      allowDangerousEmailAccountLinking: false,
      authorization: {
        params: {
          prompt: "consent",
          access_type: "offline",
          response_type: "code",
          // sendAs scopes are only needed by the CLI setup scripts. The web
          // app reads/writes the Alias table and can drop them after migration.
          scope: process.env.GMAIL_SENDAS_SCOPES === "false"
            ? "openid email profile https://www.googleapis.com/auth/gmail.modify"
            : "openid email profile https://www.googleapis.com/auth/gmail.modify https://www.googleapis.com/auth/gmail.settings.basic https://www.googleapis.com/auth/gmail.settings.sharing",
        }
      }
    }),
  ],
  pages: {
    signIn: '/',
    error: '/auth/error',
  },
  events: {
    // next-auth only calls linkAccount on the first sign-in. Persist the fresh
    // Google grant (especially gmail.modify) and token set on EVERY sign-in so
    // re-consenting after an earlier partial grant actually updates the DB.
    async signIn({ account, profile, user }) {
      const data = googleAccountUpdateData(account, profile, user);
      if (!data) return;
      try {
        await prisma.account.updateMany({
          where: { provider: "google", providerAccountId: account.providerAccountId },
          data,
        });
      } catch (error) {
        // Never log token/scope values; only the error message.
        console.error("Failed to persist Google account grant:", error?.message || "unknown error");
      }
    },
  },
  callbacks: {
    async signIn({ user }) {
      const email = String(user?.email || "").trim().toLowerCase();
      if (!email) return false;
      // With no allowlist configured, sign-in remains open (backwards
      // compatible). Env values are bootstrap; owner-managed DB entries are
      // checked afterwards so adding a user needs no env edit or restart.
      if (allowedEmails.length === 0 && allowedDomains.length === 0) return true;
      if (allowedEmails.includes(email)) return true;
      if (allowedDomains.some((domain) => email.endsWith(`@${domain}`))) return true;
      try {
        const allowed = await prisma.allowedEmail.findUnique({
          where: { email },
          select: { active: true },
        });
        return !!allowed?.active;
      } catch (error) {
        // Fail closed; never print identity or token data.
        console.error("Allowlist lookup failed:", error?.message || "unknown error");
        return false;
      }
    },
    async session({ session, user }) {
      if (session.user && user) {
        session.user.id = user.id;
      }
      return session;
    }
  }
}

const handler = NextAuth(authOptions)

export { handler as GET, handler as POST }
