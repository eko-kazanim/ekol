import { jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { user } from "../auth/schema";

export const idempotencyKey = pgTable("idempotency_key", {
  key: uuid().primaryKey(),
  actorUserId: text()
    .notNull()
    .references(() => user.id),
  result: jsonb().notNull(),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});
