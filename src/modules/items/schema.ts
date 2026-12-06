import { sql } from "drizzle-orm";
import { boolean, index, integer, jsonb, pgEnum, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { user } from "../../lib/auth/schema";
import { ecoNumeric, productCategory } from "../catalog/schema";
import { academicYear, classroom, school, student } from "../school/schema";

const tz = { withTimezone: true } as const;

// FA §4.1: only IN_CENTER items can be delivered or dropped; the other two are closed.
export const itemStatus = pgEnum("item_status", ["IN_CENTER", "DELIVERED", "DROPPED"]);
export type ItemStatus = (typeof itemStatus.enumValues)[number];

export type PointRange = { bringMin: number; bringMax: number; takeMin: number; takeMax: number };

// One row per physical item (BR-002); identical items are separate rows.
export const productItem = pgTable(
  "product_item",
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    code: text().notNull().unique(),
    schoolId: uuid()
      .notNull()
      .references(() => school.id),
    academicYearId: uuid()
      .notNull()
      .references(() => academicYear.id),
    category: productCategory().notNull(),
    name: text().notNull(),
    attributes: jsonb().$type<Record<string, string>>().notNull(),
    referenceCode: text().notNull(),
    catalogVersionId: uuid().notNull(),
    // Snapshot at intake; later catalog versions never change it (BR-015).
    co2Kg: ecoNumeric().notNull(),
    waterLiter: ecoNumeric().notNull(),
    energyKwh: ecoNumeric().notNull(),
    wasteKg: ecoNumeric().notNull(),
    ecoEdited: boolean().notNull().default(false),
    bringPoints: integer().notNull(),
    takePoints: integer().notNull(),
    pointRange: jsonb().$type<PointRange>().notNull(),
    // Optional single photo (FR-PR-04); the bytes are in stored_photo (src/lib/storage).
    photoKey: text(),
    status: itemStatus().notNull().default("IN_CENTER"),
    broughtByStudentId: uuid()
      .notNull()
      .references(() => student.id),
    createdBy: text()
      .notNull()
      .references(() => user.id),
    createdAt: timestamp(tz).notNull().defaultNow(),
    labelPrintedAt: timestamp(tz),
  },
  (t) => [
    index().on(t.status, t.category),
    index().on(t.broughtByStudentId),
    index()
      .on(t.createdAt)
      .where(sql`${t.labelPrintedAt} IS NULL`),
  ],
);

export const itemEventType = pgEnum("item_event_type", ["BRING", "DELIVER", "DROP", "CORRECTION"]);

// Append-only item history (reject_mutation trigger).
export const itemEvent = pgTable(
  "item_event",
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    itemId: uuid()
      .notNull()
      .references(() => productItem.id),
    type: itemEventType().notNull(),
    // Copied from the item so weekly quotas count without a join.
    category: productCategory().notNull(),
    studentId: uuid().references(() => student.id),
    classroomId: uuid().references(() => classroom.id),
    academicYearId: uuid()
      .notNull()
      .references(() => academicYear.id),
    actorUserId: text()
      .notNull()
      .references(() => user.id),
    reason: text(),
    at: timestamp(tz).notNull().defaultNow(),
  },
  (t) => [index().on(t.studentId, t.type, t.category, t.at), index().on(t.itemId)],
);

// FR-DL-05: a manager's single-use permission to exceed one weekly take quota, with a reason.
export const quotaException = pgTable(
  "quota_exception",
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    studentId: uuid()
      .notNull()
      .references(() => student.id),
    academicYearId: uuid()
      .notNull()
      .references(() => academicYear.id),
    category: productCategory().notNull(),
    reason: text().notNull(),
    grantedBy: text()
      .notNull()
      .references(() => user.id),
    createdAt: timestamp(tz).notNull().defaultNow(),
    usedAt: timestamp(tz),
    usedForItemId: uuid().references(() => productItem.id),
  },
  (t) => [
    index("quota_exception_unused")
      .on(t.studentId, t.category)
      .where(sql`${t.usedAt} IS NULL`),
  ],
);
