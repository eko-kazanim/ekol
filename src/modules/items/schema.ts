import { sql } from "drizzle-orm";
import { boolean, check, index, integer, jsonb, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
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
    // Set on delivery; a correction may change it or clear it (undoing the delivery).
    receivedByStudentId: uuid().references(() => student.id),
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

// FA §6.1: the item fields a correction may change; also the snapshot a request is checked against.
export type ItemState = {
  name: string;
  attributes: Record<string, string>;
  broughtByStudentId: string;
  receivedByStudentId: string | null;
  bringPoints: number;
  takePoints: number;
  co2Kg: string;
  waterLiter: string;
  energyKwh: string;
  wasteKg: string;
  status: ItemStatus;
};

export const correctionStatus = pgEnum("correction_status", ["PENDING", "APPROVED", "REJECTED"]);
export type CorrectionStatus = (typeof correctionStatus.enumValues)[number];

// A correction that waits for a manager (after delivery, or by someone other than the creator).
export const correctionRequest = pgTable(
  "correction_request",
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    itemId: uuid()
      .notNull()
      .references(() => productItem.id),
    // The item as it was when asked; approval is refused if it has changed since.
    before: jsonb().$type<ItemState>().notNull(),
    after: jsonb().$type<ItemState>().notNull(),
    reason: text().notNull(),
    status: correctionStatus().notNull().default("PENDING"),
    requestedBy: text()
      .notNull()
      .references(() => user.id),
    requestedAt: timestamp(tz).notNull().defaultNow(),
    decidedBy: text().references(() => user.id),
    decidedAt: timestamp(tz),
    decisionReason: text(),
  },
  (t) => [
    uniqueIndex("correction_one_pending_per_item")
      .on(t.itemId)
      .where(sql`${t.status} = 'PENDING'`),
    check("correction_decider_not_requester", sql`${t.decidedBy} IS NULL OR ${t.decidedBy} <> ${t.requestedBy}`),
    index().on(t.status, t.requestedAt),
  ],
);
