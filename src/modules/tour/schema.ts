import { pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";
import { user } from "../../lib/auth/schema";

// Which guided tours a user has finished or skipped, so they do not start again on another device.
export const userTour = pgTable(
  "user_tour",
  {
    userId: text()
      .notNull()
      .references(() => user.id),
    tourKey: text().notNull(),
    completedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.tourKey] })],
);
