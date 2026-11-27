import { sql } from "drizzle-orm";
import {
  date,
  foreignKey,
  index,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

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
  (t) => [unique().on(t.schoolId, t.name)],
);

export const classroom = pgTable(
  "classroom",
  {
    id: id(),
    academicYearId: uuid().notNull().references(() => academicYear.id),
    code: text().notNull(),
    teacherName: text().notNull(),
    // Filled when the teacher's account exists; the Excel import may arrive before invitations.
    teacherUserId: text(),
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
