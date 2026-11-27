import { eq } from "drizzle-orm";
import { expect, test } from "vitest";
import { enrollment, student } from "@/modules/school/schema";
import { seedYear, withRollback } from "@/test/db";

test("a student has at most one enrollment per academic year", () =>
  withRollback(async (db) => {
    const { school, year, classroom } = await seedYear(db);
    const [s] = await db
      .insert(student)
      .values({ schoolId: school.id, schoolNumber: "630", firstName: "Ali", lastName: "Kaya", cardCode: "O-TEST-0001" })
      .returning();
    await db.insert(enrollment).values({ studentId: s.id, academicYearId: year.id, classroomId: classroom.id });

    await expect(
      db.insert(enrollment).values({ studentId: s.id, academicYearId: year.id, classroomId: classroom.id }),
    ).rejects.toMatchObject({ cause: { code: "23505" } });
  }));

test("AD-17 search name folds Turkish letters", () =>
  withRollback(async (db) => {
    const { school } = await seedYear(db);
    const [s] = await db
      .insert(student)
      .values({ schoolId: school.id, schoolNumber: "631", firstName: "Şükrü", lastName: "IŞIK", cardCode: "O-TEST-0002" })
      .returning();
    const [row] = await db.select({ name: student.searchName }).from(student).where(eq(student.id, s.id));
    expect(row.name).toBe("sukru isik");
  }));
