import { betterAuth } from "better-auth";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { db } from "@/db";
import * as schema from "@/db/schema";

const fallbackBaseURL = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
const configuredTrustedOrigins = (process.env.BETTER_AUTH_TRUSTED_ORIGINS || "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);
const allowedHosts = [
  ...new Set([
    new URL(fallbackBaseURL).host,
    ...configuredTrustedOrigins.map((origin) => new URL(origin).host),
  ]),
];

export const auth = betterAuth({
  baseURL: {
    allowedHosts,
    protocol: "auto",
    fallback: fallbackBaseURL,
  },
  secret: process.env.BETTER_AUTH_SECRET,
  trustedOrigins: [
    fallbackBaseURL,
    ...configuredTrustedOrigins,
  ],
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: {
      user: schema.user,
      session: schema.session,
      account: schema.account,
      verification: schema.verification,
    },
  }),
  emailAndPassword: { enabled: true },
});
export type Session = typeof auth.$Infer.Session;
