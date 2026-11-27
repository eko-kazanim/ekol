import { sql } from "drizzle-orm";
import {
  date,
  foreignKey,
  index,
  pgEnum,
  pgTable,
  text,
  timestamp,
  jsonb,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { user } from "../../lib/auth/schema";

const id = () => uuid().primaryKey().default(sql`uuidv7()`);
const createdAt = () => timestamp({ withTimezone: true }).notNull().defaultNow();

export const school = pgTable("school", {
  id: id(),
  name: text().notNull(),
  createdAt: createdAt(),
});

export const academicYearStatus = pgEnum("academic_year_status", ["OPEN", "CLOSED"]);

export const academicYear = pgTable(
  "academic_year",
  {
    id: id(),
    schoolId: uuid().notNull().references(() => school.id),
    name: text().notNull(),
    startsOn: date().notNull(),
    endsOn: date().notNull(),
    status: academicYearStatus().notNull().default("OPEN"),
    createdAt: createdAt(),
  },
  (t) => [
    unique().on(t.schoolId, t.name),
    // All daily work is written to the single open year.
    uniqueIndex("academic_year_one_open_per_school")
      .on(t.schoolId)
      .where(sql`${t.status} = 'OPEN'`),
  ],
);

export const classroom = pgTable(
  "classroom",
  {
    id: id(),
    academicYearId: uuid().notNull().references(() => academicYear.id),
    code: text().notNull(),
    teacherName: text().notNull(),
    // Linked by hand in class management: the Excel import may arrive before invitations,
    // and matching accounts by name is unreliable.
    teacherUserId: text().references(() => user.id),
    createdAt: createdAt(),
  },
  (t) => [
    unique().on(t.academicYearId, t.code),
    // Target of the composite FK that keeps an enrollment's class inside its own year.
    unique().on(t.id, t.academicYearId),
  ],
);

export const student = pgTable(
  "student",
  {
    id: id(),
    schoolId: uuid().notNull().references(() => school.id),
    // Assumed permanent within the school; FR-AY-04 matches students across years by it.
    schoolNumber: text().notNull(),
    firstName: text().notNull(),
    lastName: text().notNull(),
    // Turkish letters are folded before lower() so "sukru" matches "Şükrü" regardless of collation (AD-17).
    searchName: text()
      .notNull()
      .generatedAlwaysAs(
        sql`lower(translate(first_name || ' ' || last_name, 'ÇĞİIÖŞÜçğıöşü', 'CGIIOSUcgiosu'))`,
      ),
    // Opaque and replaceable: revoking a card means issuing a new code (AD-10).
    cardCode: text().notNull().unique(),
    createdAt: createdAt(),
  },
  (t) => [
    unique().on(t.schoolId, t.schoolNumber),
    index().using("gin", t.searchName.op("gin_trgm_ops")),
  ],
);

export const enrollment = pgTable(
  "enrollment",
  {
    id: id(),
    studentId: uuid().notNull().references(() => student.id),
    academicYearId: uuid().notNull().references(() => academicYear.id),
    classroomId: uuid().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    unique().on(t.studentId, t.academicYearId),
    foreignKey({
      columns: [t.classroomId, t.academicYearId],
      foreignColumns: [classroom.id, classroom.academicYearId],
    }),
    index().on(t.classroomId),
  ],
);

export const importBatchStatus = pgEnum("import_batch_status", ["PENDING", "APPLIED", "DISCARDED"]);

// Holds a validated Excel upload between preview and confirmation (AD-15),
// so a bad file never touches live data.
export const importBatch = pgTable("import_batch", {
  id: id(),
  academicYearId: uuid()
    .notNull()
    .references(() => academicYear.id),
  fileName: text().notNull(),
  rows: jsonb().notNull(),
  errors: jsonb().notNull(),
  status: importBatchStatus().notNull().default("PENDING"),
  uploadedBy: text()
    .notNull()
    .references(() => user.id),
  createdAt: createdAt(),
  appliedAt: timestamp({ withTimezone: true }),
});
