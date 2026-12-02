import { sql } from "drizzle-orm";
import { index, integer, pgEnum, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { user } from "../../lib/auth/schema";
import { bonusRequest } from "../bonus/schema";
import { ecoNumeric } from "../catalog/schema";
import { productItem } from "../items/schema";
import { academicYear, classroom, student } from "../school/schema";

// Both ledgers are append-only (AGENTS.md rule 1). Totals are SUMs, never stored (FR-PT-09).
// Every row copies the student's class at that moment (BR-010).

const tz = { withTimezone: true } as const;

export const pointKind = pgEnum("point_kind", ["BRING", "TAKE", "BONUS", "CORRECTION"]);

export const pointLedger = pgTable(
  "point_ledger",
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    studentId: uuid()
      .notNull()
      .references(() => student.id),
    academicYearId: uuid()
      .notNull()
      .references(() => academicYear.id),
    classroomId: uuid()
      .notNull()
      .references(() => classroom.id),
    kind: pointKind().notNull(),
    points: integer().notNull(),
    itemId: uuid().references(() => productItem.id),
    bonusRequestId: uuid().references(() => bonusRequest.id),
    actorUserId: text()
      .notNull()
      .references(() => user.id),
    at: timestamp(tz).notNull().defaultNow(),
  },
  (t) => [
    index().on(t.academicYearId, t.studentId),
    index().on(t.academicYearId, t.classroomId),
    // Goal progress sums points inside a date window.
    index().on(t.academicYearId, t.at),
  ],
);

// Points and eco values are independent; no formula links them (BR-006).
export const ecoRole = pgEnum("eco_role", ["BRINGER", "RECEIVER"]);

export const ecoLedger = pgTable(
  "eco_ledger",
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    studentId: uuid()
      .notNull()
      .references(() => student.id),
    academicYearId: uuid()
      .notNull()
      .references(() => academicYear.id),
    classroomId: uuid()
      .notNull()
      .references(() => classroom.id),
    // The school total sums only BRINGER rows, so each item counts once (BR-009).
    role: ecoRole().notNull(),
    itemId: uuid()
      .notNull()
      .references(() => productItem.id),
    co2Kg: ecoNumeric().notNull(),
    waterLiter: ecoNumeric().notNull(),
    energyKwh: ecoNumeric().notNull(),
    wasteKg: ecoNumeric().notNull(),
    at: timestamp(tz).notNull().defaultNow(),
  },
  (t) => [index().on(t.academicYearId, t.studentId), index().on(t.academicYearId, t.role)],
);
