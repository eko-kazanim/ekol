import { sql } from "drizzle-orm";
import { check, date, index, integer, pgEnum, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { user } from "../../lib/auth/schema";
import { academicYear } from "../school/schema";

// FR-GL-01: goals are defined separately for students and for classes, on total points only.
export const goalScope = pgEnum("goal_scope", ["STUDENT", "CLASS"]);
export type GoalScope = (typeof goalScope.enumValues)[number];

export const goal = pgTable(
  "goal",
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    academicYearId: uuid()
      .notNull()
      .references(() => academicYear.id),
    scope: goalScope().notNull(),
    title: text().notNull(),
    targetPoints: integer().notNull(),
    // Inclusive calendar days in Turkey time (FR-GL-02).
    startsOn: date().notNull(),
    endsOn: date().notNull(),
    // FR-GL-03: "approaching" from this share of the target; 75 unless the manager changes it.
    thresholdPercent: integer().notNull().default(75),
    createdBy: text()
      .notNull()
      .references(() => user.id),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("goal_target_positive", sql`${t.targetPoints} > 0`),
    check("goal_threshold_range", sql`${t.thresholdPercent} BETWEEN 1 AND 99`),
    check("goal_dates_ordered", sql`${t.startsOn} <= ${t.endsOn}`),
    index().on(t.academicYearId, t.endsOn),
  ],
);
