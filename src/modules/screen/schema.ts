import { sql } from "drizzle-orm";
import { numeric, pgEnum, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { user } from "../../lib/auth/schema";
import { classroom, school } from "../school/schema";

const tz = { withTimezone: true } as const;

// AD-20: a public screen opens with a device link instead of a login. Only the token's hash is
// stored; with a classroom it becomes that class's smart-board view.
export const displayDevice = pgTable("display_device", {
  id: uuid().primaryKey().default(sql`uuidv7()`),
  schoolId: uuid()
    .notNull()
    .references(() => school.id),
  name: text().notNull(),
  tokenHash: text().notNull().unique(),
  classroomId: uuid().references(() => classroom.id),
  createdBy: text()
    .notNull()
    .references(() => user.id),
  createdAt: timestamp(tz).notNull().defaultNow(),
  lastSeenAt: timestamp(tz),
  revokedAt: timestamp(tz),
});

// FA §8.2: the school picks how students appear on public screens.
export const screenNameMode = pgEnum("screen_name_mode", ["INITIALS", "NUMBER"]);
export type ScreenNameMode = (typeof screenNameMode.enumValues)[number];

export const screenSetting = pgTable("screen_setting", {
  schoolId: uuid()
    .primaryKey()
    .references(() => school.id),
  nameMode: screenNameMode().notNull().default("INITIALS"),
});

export const ecoMetric = pgEnum("eco_metric", ["co2Kg", "waterLiter", "energyKwh", "wasteKg"]);
export type EcoMetric = (typeof ecoMetric.enumValues)[number];

// FR-EV-06: everyday equivalents with their source, entered by the school from the environmental
// team's figures. Nothing is shown until a row exists; the app never invents factors.
export const ecoEquivalent = pgTable(
  "eco_equivalent",
  {
    schoolId: uuid()
      .notNull()
      .references(() => school.id),
    metric: ecoMetric().notNull(),
    // e.g. "km araba yolculuğu"; factor = how many of these one unit of the metric equals.
    label: text().notNull(),
    factor: numeric({ precision: 14, scale: 6 }).notNull(),
    source: text().notNull(),
  },
  (t) => [primaryKey({ columns: [t.schoolId, t.metric] })],
);
