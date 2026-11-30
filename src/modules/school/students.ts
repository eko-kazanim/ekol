import { and, asc, eq, ilike, or } from "drizzle-orm";
import type { Db } from "@/lib/db";
import { authorize, type Actor } from "@/lib/policy";
import { foldTurkish } from "@/lib/search";
import { classroom, enrollment, student } from "./schema";

export async function listClassrooms(db: Db, actor: Actor, yearId: string) {
  authorize(actor, { type: "student.view" });
  return db
    .select({ id: classroom.id, code: classroom.code, teacherName: classroom.teacherName })
    .from(classroom)
    .where(eq(classroom.academicYearId, yearId))
    .orderBy(asc(classroom.code));
}

const LIST_LIMIT = 200;

// Search by school number or name, Turkish-letter insensitive (AD-17).
export async function listStudents(
  db: Db,
  actor: Actor,
  filter: { yearId: string; classroomId?: string; q?: string },
) {
  authorize(actor, { type: "student.view" });
  const q = filter.q?.trim();
  return db
    .select({
      id: student.id,
      schoolNumber: student.schoolNumber,
      firstName: student.firstName,
      lastName: student.lastName,
      cardCode: student.cardCode,
      classCode: classroom.code,
      classroomId: classroom.id,
    })
    .from(enrollment)
    .innerJoin(student, eq(student.id, enrollment.studentId))
    .innerJoin(classroom, eq(classroom.id, enrollment.classroomId))
    .where(
      and(
        eq(enrollment.academicYearId, filter.yearId),
        filter.classroomId ? eq(enrollment.classroomId, filter.classroomId) : undefined,
        q ? or(eq(student.schoolNumber, q), ilike(student.searchName, `%${foldTurkish(q)}%`)) : undefined,
      ),
    )
    .orderBy(asc(classroom.code), asc(student.lastName), asc(student.firstName))
    .limit(LIST_LIMIT);
}

// The student as seen at an intake or delivery desk: enrolled in the given year, with their class.
export async function getEnrolledStudent(db: Db, actor: Actor, yearId: string, by: { id?: string; cardCode?: string; schoolNumber?: string }) {
  authorize(actor, { type: "student.view" });
  // Without a key the query below would return an arbitrary student.
  if (!by.id && !by.cardCode && !by.schoolNumber) return null;
  const [row] = await db
    .select({
      id: student.id,
      schoolNumber: student.schoolNumber,
      firstName: student.firstName,
      lastName: student.lastName,
      classCode: classroom.code,
      classroomId: classroom.id,
    })
    .from(enrollment)
    .innerJoin(student, eq(student.id, enrollment.studentId))
    .innerJoin(classroom, eq(classroom.id, enrollment.classroomId))
    .where(
      and(
        eq(enrollment.academicYearId, yearId),
        by.id ? eq(student.id, by.id) : undefined,
        by.cardCode ? eq(student.cardCode, by.cardCode) : undefined,
        by.schoolNumber ? eq(student.schoolNumber, by.schoolNumber) : undefined,
      ),
    );
  return row ?? null;
}
