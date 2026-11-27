import { jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

export const idempotencyKey = pgTable("idempotency_key", {
  key: uuid().primaryKey(),
  actorUserId: text().notNull(),
  result: jsonb().notNull(),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});
