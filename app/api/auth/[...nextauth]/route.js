import NextAuth from "next-auth"
import GoogleProvider from "next-auth/providers/google"
import { PrismaAdapter } from "@auth/prisma-adapter"
import { systemPrisma as prisma } from "../../../../lib/tenant"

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

export const authOptions = {
  adapter: PrismaAdapter(prisma),
  providers: [
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
      // Google is the only provider and verifies email ownership; legacy rows
      // in this deployment need email-based linking or sign-in fails with
      // OAuthAccountNotLinked. Restrict with ALLOWED_EMAILS in production.
      allowDangerousEmailAccountLinking: true,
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
    // Persist the Google identity at sign-in so /api/gmail/accounts never has
    // to spend Gmail API quota on getProfile just to show an account name.
    async signIn({ account, profile }) {
      if (account?.provider === "google" && profile?.email) {
        try {
          await prisma.account.updateMany({
            where: { provider: "google", providerAccountId: account.providerAccountId },
            data: { gmailAddress: String(profile.email).toLowerCase() },
          });
        } catch (error) {
          console.error("Failed to cache Gmail address:", error?.message || "unknown error");
        }
      }
    },
  },
  callbacks: {
    async signIn({ user }) {
      const email = user?.email?.toLowerCase();
      if (!email) return false;
      // With no allowlist configured, sign-in remains open (backwards
      // compatible). Set ALLOWED_EMAILS / ALLOWED_EMAIL_DOMAINS to restrict.
      if (allowedEmails.length === 0 && allowedDomains.length === 0) return true;
      return allowedEmails.includes(email) ||
        allowedDomains.some((domain) => email.endsWith(`@${domain}`));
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
