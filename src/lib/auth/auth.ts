import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { eq } from "drizzle-orm";
import { db } from "../db";
import * as schema from "../db/schema";

// Better Auth only authenticates (passwords, sessions, cookies, rate limits).
// Roles and permissions are decided in src/lib/policy (AD-06), not here.
export const auth = betterAuth({
  database: drizzleAdapter(db, { provider: "pg", schema }),
  // Extra origins allowed to sign in besides BETTER_AUTH_URL, e.g. a phone testing the dev server
  // over the LAN (https://192.168.x.x:3000). Leave empty in production.
  trustedOrigins: process.env.TRUSTED_ORIGINS?.split(",").filter(Boolean) ?? [],
  emailAndPassword: {
    enabled: true,
    // Accounts are opened only through invitations (FR-AC-01, BR-018).
    disableSignUp: true,
    minPasswordLength: 8,
  },
  user: {
    additionalFields: {
      role: { type: "string", required: true, input: false },
      status: { type: "string", required: true, input: false, defaultValue: "ACTIVE" },
    },
  },
  rateLimit: {
    enabled: true,
    storage: "database",
    customRules: { "/sign-in/email": { window: 60, max: 5 } },
  },
  databaseHooks: {
    session: {
      create: {
        // A disabled account cannot start a session (FR-AC-08).
        before: async (session) => {
          const [u] = await db
            .select({ status: schema.user.status })
            .from(schema.user)
            .where(eq(schema.user.id, session.userId));
          return u?.status === "ACTIVE";
        },
      },
    },
  },
  plugins: [nextCookies()],
});
