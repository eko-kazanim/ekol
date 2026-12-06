import { customType, pgTable, text, timestamp } from "drizzle-orm/pg-core";

const bytea = customType<{ data: Buffer }>({ dataType: () => "bytea" });

// Photos live in the database so the app runs on hosts without a persistent disk (Netlify) and
// every database backup includes them. Processed photos are small (at most 1200 px JPEG).
export const storedPhoto = pgTable("stored_photo", {
  key: text().primaryKey(),
  data: bytea().notNull(),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});
