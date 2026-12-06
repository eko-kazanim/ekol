import { sql } from "drizzle-orm";
import { check, index, integer, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { user } from "../../lib/auth/schema";

// FA §5.11: in-app notifications only. Not a ledger: read_at is set when the user opens it.
export const notification = pgTable(
  "notification",
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    recipientUserId: text()
      .notNull()
      .references(() => user.id),
    kind: text().notNull(),
    title: text().notNull(),
    link: text(),
    // Names the event (e.g. "bonus-decided:<id>"), so one event never notifies a person twice.
    eventKey: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    readAt: timestamp({ withTimezone: true }),
  },
  (t) => [unique().on(t.recipientUserId, t.eventKey), index().on(t.recipientUserId, t.createdAt)],
);

// One row: when the time-based notifications were last checked (see sweep.ts).
export const notificationSweep = pgTable(
  "notification_sweep",
  {
    id: integer().primaryKey().default(1),
    sweptAt: timestamp({ withTimezone: true }).notNull(),
  },
  (t) => [check("notification_sweep_single_row", sql`${t.id} = 1`)],
);
