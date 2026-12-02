import { randomUUID } from "node:crypto";
import { describe, expect, test } from "vitest";
import { generateCode } from "@/lib/codes";
import { db } from "@/lib/db";
import { pointLedger } from "@/modules/ledgers/schema";
import { classroom, enrollment, student } from "@/modules/school/schema";
import { insertActor } from "@/test/db";
import { setupDesk } from "@/test/desk";
import { classRanking, createGoal, goalProgress, studentRanking } from "./service";

/** An open year with one class (2-A); helpers add students and raw ledger points at chosen times. */
async function goalDesk() {
  const desk = await setupDesk(db);
  const addStudent = async (firstName: string, classroomId = desk.classroom.id) => {
    const [s] = await db
      .insert(student)
      .values({ schoolId: desk.student.schoolId, schoolNumber: randomUUID().slice(0, 8), firstName, lastName: "Test", cardCode: generateCode("O") })
      .returning();
    await db.insert(enrollment).values({ studentId: s.id, academicYearId: desk.year.id, classroomId });
    return s;
  };
  const addPoints = (studentId: string, points: number, at: string, classroomId = desk.classroom.id) =>
    db.insert(pointLedger).values({ studentId, academicYearId: desk.year.id, classroomId, kind: "BONUS", points, actorUserId: desk.admin.id, at: new Date(at) });
  const studentGoal = (overrides: Partial<Parameters<typeof createGoal>[2]> = {}) =>
    createGoal(db, desk.admin, {
      scope: "STUDENT",
      title: "Kasım",
      targetPoints: 100,
      startsOn: "2026-11-01",
      endsOn: "2026-11-30",
      thresholdPercent: 75,
      ...overrides,
    });
  return { ...desk, addStudent, addPoints, studentGoal };
}

const NOV = "2026-11-15T12:00:00+03:00";

describe("FR-GL-03/04 goal lists", () => {
  test("74% is not listed, 75% is approaching, 100% and above have achieved", async () => {
    const { admin, addStudent, addPoints, studentGoal } = await goalDesk();
    const [a, b, c, d] = [await addStudent("A"), await addStudent("B"), await addStudent("C"), await addStudent("D")];
    await addPoints(a.id, 74, NOV);
    await addPoints(b.id, 75, NOV);
    await addPoints(c.id, 100, NOV);
    await addPoints(d.id, 120, NOV);

    const { achieved, approaching } = await goalProgress(db, admin, await studentGoal());
    expect(achieved.map((r) => [r.id, r.percent])).toEqual([
      [d.id, 120],
      [c.id, 100],
    ]);
    expect(approaching.map((r) => [r.id, r.percent])).toEqual([[b.id, 75]]);
  });

  test("the window is whole days in Turkey time", async () => {
    const { admin, addStudent, addPoints, studentGoal } = await goalDesk();
    const s = await addStudent("Sınır");
    await addPoints(s.id, 1000, "2026-10-31T23:59:00+03:00"); // before the start
    await addPoints(s.id, 80, "2026-11-30T23:59:00+03:00"); // last minute of the end day
    await addPoints(s.id, 1000, "2026-12-01T00:00:00+03:00"); // just after the end

    const { achieved, approaching } = await goalProgress(db, admin, await studentGoal());
    expect(achieved).toHaveLength(0);
    expect(approaching.map((r) => r.points)).toEqual([80]);
  });

  test("class goals use the class on each ledger row, so a moved student's points stay with the old class", async () => {
    const desk = await goalDesk();
    const [other] = await db.insert(classroom).values({ academicYearId: desk.year.id, code: "2-B", teacherName: "B" }).returning();
    const mover = await desk.addStudent("Taşınan", other.id);
    await desk.addPoints(mover.id, 60, NOV, desk.classroom.id); // earned while in 2-A
    await desk.addPoints(mover.id, 50, NOV, other.id); // earned after moving to 2-B

    const g = await desk.studentGoal({ scope: "CLASS", targetPoints: 50 });
    const { achieved } = await goalProgress(db, desk.admin, g);
    expect(Object.fromEntries(achieved.map((r) => [r.name, r.points]))).toEqual({ "2-A": 60, "2-B": 50 });
  });
});

describe("FR-GL-06 ranking", () => {
  test("equal points share a place and the next place has no gap (1, 1, 2)", async () => {
    const { admin, year, student: deskStudent, addStudent, addPoints } = await goalDesk();
    const [a, b, c] = [await addStudent("Ayla"), await addStudent("Banu"), await addStudent("Cem")];
    await addPoints(a.id, 10, NOV);
    await addPoints(b.id, 10, NOV);
    await addPoints(c.id, 5, NOV);

    const places = Object.fromEntries((await studentRanking(db, admin, year.id)).map((r) => [r.id, r.place]));
    expect([places[a.id], places[b.id], places[c.id], places[deskStudent.id]]).toEqual([1, 1, 2, 3]);
  });

  test("a searched student keeps their real place", async () => {
    const { admin, year, addStudent, addPoints } = await goalDesk();
    const top = await addStudent("Birinci");
    const second = await addStudent("Şükrü");
    await addPoints(top.id, 20, NOV);
    await addPoints(second.id, 10, NOV);

    const [found] = await studentRanking(db, admin, year.id, "sukru");
    expect(found).toMatchObject({ id: second.id, place: 2 });
  });

  test("class ranking totals and averages per class", async () => {
    const desk = await goalDesk();
    const s = await desk.addStudent("Ek");
    await desk.addPoints(s.id, 9, NOV);
    const [row] = await classRanking(db, desk.admin, desk.year.id);
    // Two students in 2-A (the desk student and this one): 9 points, average 4.5.
    expect(row).toMatchObject({ code: "2-A", points: 9, students: 2, average: "4.5", place: 1 });
  });
});

describe("goal management", () => {
  test("a teacher cannot create goals", async () => {
    await goalDesk();
    const teacher = await insertActor(db, "TEACHER");
    await expect(
      createGoal(db, teacher, { scope: "STUDENT", title: "x", targetPoints: 10, startsOn: "2026-11-01", endsOn: "2026-11-30", thresholdPercent: 75 }),
    ).rejects.toThrow(/yetkiniz yok/);
  });

  test("goal dates must fall inside the academic year", async () => {
    const { studentGoal } = await goalDesk();
    await expect(studentGoal({ endsOn: "2027-07-15" })).rejects.toThrow(/eğitim yılının içinde/);
    await expect(studentGoal({ startsOn: "2026-12-01", endsOn: "2026-11-01" })).rejects.toThrow(/önce olamaz/);
  });
});
