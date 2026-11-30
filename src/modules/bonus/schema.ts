import { sql } from "drizzle-orm";
import { check, index, integer, pgEnum, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { user } from "../../lib/auth/schema";
import { academicYear, school, student } from "../school/schema";

const tz = { withTimezone: true } as const;

export const bonusStatus = pgEnum("bonus_status", ["PENDING", "APPROVED", "REJECTED"]);
export type BonusStatus = (typeof bonusStatus.enumValues)[number];

// FR-BN-01…07. Points reach the ledger only on approval by a different authorized user.
export const bonusRequest = pgTable(
  "bonus_request",
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    studentId: uuid()
      .notNull()
      .references(() => student.id),
    academicYearId: uuid()
      .notNull()
      .references(() => academicYear.id),
    points: integer().notNull(),
    reason: text().notNull(),
    status: bonusStatus().notNull().default("PENDING"),
    proposedBy: text()
      .notNull()
      .references(() => user.id),
    proposedAt: timestamp(tz).notNull().defaultNow(),
    decidedBy: text().references(() => user.id),
    decidedAt: timestamp(tz),
    decisionReason: text(),
  },
  (t) => [
    check("bonus_points_positive", sql`${t.points} > 0`),
    // BR-012 / FR-BN-05, enforced by the database as well as the service.
    check("bonus_decider_not_proposer", sql`${t.decidedBy} IS NULL OR ${t.decidedBy} <> ${t.proposedBy}`),
    index().on(t.status, t.proposedAt),
    index().on(t.academicYearId, t.studentId),
  ],
);

// FR-BN-03 limits; one row per school, editable by managers.
export const bonusSetting = pgTable("bonus_setting", {
  schoolId: uuid()
    .primaryKey()
    .references(() => school.id),
  maxPerRequest: integer().notNull(),
  maxPerStudentYear: integer().notNull(),
});
