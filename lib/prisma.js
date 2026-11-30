import { PrismaClient } from "@prisma/client"

const globalForPrisma = globalThis;

// Never enable `query` logging here: Prisma query events include bound
// parameters, which can be OAuth tokens or encrypted SMTP secrets.
export const prisma =
  globalForPrisma.prisma ||
  new PrismaClient({
    log: ["error"],
  })

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma
