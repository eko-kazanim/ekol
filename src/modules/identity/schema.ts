import { sql } from "drizzle-orm";
import { index, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { user, userRole } from "../../lib/auth/schema";

// "Expired" is not stored; it is derived from expires_at.
export const invitationStatus = pgEnum("invitation_status", ["PENDING", "ACCEPTED", "REVOKED"]);

export const invitation = pgTable(
  "invitation",
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    email: text().notNull(),
    name: text().notNull(),
    role: userRole().notNull(),
    // SHA-256 of the link token; the token itself is never stored (NFR-SEC-10).
    tokenHash: text().notNull().unique(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    status: invitationStatus().notNull().default("PENDING"),
    // Null only for the first system admin, invited by scripts/invite-admin.mjs.
    invitedBy: text().references(() => user.id),
    acceptedUserId: text().references(() => user.id),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("invitation_one_pending_per_email")
      .on(t.email)
      .where(sql`${t.status} = 'PENDING'`),
    index().on(t.createdAt),
  ],
);
