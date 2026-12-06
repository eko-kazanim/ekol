import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { describe, expect, test } from "vitest";
import { generateCode } from "@/lib/codes";
import { db } from "@/lib/db";
import { approveBonus, proposeBonus, rejectBonus, updateBonusSettings } from "@/modules/bonus/service";
import { createGoal } from "@/modules/goals/service";
import { pointLedger } from "@/modules/ledgers/schema";
import { setClassTeacher } from "@/modules/school/classes";
import { classroom, enrollment, student } from "@/modules/school/schema";
import { insertActor } from "@/test/db";
import { setupDesk } from "@/test/desk";
import { notification } from "./schema";
import { notify, openNotification } from "./service";
import { sweep, sweepIfDue } from "./sweep";

const inbox = (userId: string) => db.select().from(notification).where(eq(notification.recipientUserId, userId));

/** Two classes with linked teachers, one student each, and the people who decide on bonuses. */
async function notificationDesk() {
  const desk = await setupDesk(db);
  const teacher = await insertActor(db, "TEACHER");
  const otherTeacher = await insertActor(db, "TEACHER");
  const oab = await insertActor(db, "OAB_ADMIN");
  await setClassTeacher(db, desk.admin, desk.classroom.id, teacher.id);
  await updateBonusSettings(db, desk.admin, { maxPerRequest: 10, maxPerStudentYear: 50 });

  const [otherClass] = await db.insert(classroom).values({ academicYearId: desk.year.id, code: "3-B", teacherName: "Başka" }).returning();
  await setClassTeacher(db, desk.admin, otherClass.id, otherTeacher.id);
  const [otherStudent] = await db
    .insert(student)
    .values({ schoolId: desk.student.schoolId, schoolNumber: randomUUID().slice(0, 8), firstName: "Ece", lastName: "Su", cardCode: generateCode("O") })
    .returning();
  await db.insert(enrollment).values({ studentId: otherStudent.id, academicYearId: desk.year.id, classroomId: otherClass.id });
  return { ...desk, teacher, otherTeacher, oab, otherClass, otherStudent };
}

describe("FA §5.11 notifications", () => {
  test("a bonus proposal notifies the approvers but not the proposer; the decision notifies the proposer", async () => {
    const { admin, oab, teacher, student: st } = await notificationDesk();
    const req = await proposeBonus(db, teacher, { studentId: st.id, points: 5, reason: "Gönüllü" });

    expect((await inbox(admin.id)).map((n) => n.kind)).toEqual(["BONUS_PENDING"]);
    expect((await inbox(oab.id)).map((n) => n.title)).toEqual(["Bonus onay bekliyor: Ali Kaya, 5 puan"]);
    expect(await inbox(teacher.id)).toHaveLength(0);

    await approveBonus(db, oab, req.id);
    expect((await inbox(teacher.id)).map((n) => n.kind)).toEqual(["BONUS_APPROVED"]);

    const own = await proposeBonus(db, oab, { studentId: st.id, points: 3, reason: "Yardım" });
    expect((await inbox(oab.id)).filter((n) => n.kind === "BONUS_PENDING")).toHaveLength(1);
    await rejectBonus(db, admin, own.id, "Uygun değil");
    const rejected = (await inbox(oab.id)).find((n) => n.kind === "BONUS_REJECTED");
    expect(rejected?.title).toContain("Uygun değil");
  });

  test("the same event never notifies a person twice", async () => {
    const user = await insertActor(db, "SCHOOL_ADMIN");
    const n = { kind: "YEAR_CLOSING", title: "T", eventKey: `test:${randomUUID()}` } as const;
    await notify(db, [user.id, user.id], n);
    await notify(db, [user.id], n);
    expect(await inbox(user.id)).toHaveLength(1);
  });

  test("goal thresholds notify each class's teacher about their own students only, and admins once per goal", async () => {
    const { admin, teacher, otherTeacher, year, classroom: cls, otherClass, student: st, otherStudent } = await notificationDesk();
    await createGoal(db, admin, { scope: "STUDENT", title: "Ekim", targetPoints: 10, startsOn: "2026-10-01", endsOn: "2026-10-31", thresholdPercent: 75 });
    const at = new Date("2026-10-15T10:00:00+03:00");
    await db.insert(pointLedger).values([
      { studentId: st.id, academicYearId: year.id, classroomId: cls.id, kind: "CORRECTION", points: 10, actorUserId: admin.id, at },
      { studentId: otherStudent.id, academicYearId: year.id, classroomId: otherClass.id, kind: "CORRECTION", points: 8, actorUserId: admin.id, at },
    ]);

    const now = new Date("2026-10-20T12:00:00+03:00");
    await sweep(db, now);
    await sweep(db, now);

    expect((await inbox(teacher.id)).map((n) => n.title)).toEqual(["Ali Kaya “Ekim” hedefine ulaştı (10 puan)"]);
    expect((await inbox(otherTeacher.id)).map((n) => n.title)).toEqual(["Ece Su “Ekim” hedefine yaklaştı (%80)"]);
    expect((await inbox(admin.id)).map((n) => n.kind).sort()).toEqual(["GOAL_ACHIEVED", "GOAL_APPROACHING"]);
  });

  test("admins are told once when the open year ends within 14 days", async () => {
    const { admin, teacher } = await notificationDesk();
    await sweep(db, new Date("2027-06-10T12:00:00+03:00"));
    expect((await inbox(admin.id)).filter((n) => n.kind === "YEAR_CLOSING")).toHaveLength(0);

    await sweep(db, new Date("2027-06-20T12:00:00+03:00"));
    await sweep(db, new Date("2027-06-21T12:00:00+03:00"));
    expect((await inbox(admin.id)).filter((n) => n.kind === "YEAR_CLOSING")).toHaveLength(1);
    expect(await inbox(teacher.id)).toHaveLength(0);
  });

  test("two requests at the same moment run the sweep once; the next run waits 10 minutes", async () => {
    await notificationDesk();
    const now = new Date("2026-11-02T09:00:00+03:00");
    await db.execute(sql`DELETE FROM notification_sweep`);

    const runs = await Promise.all([sweepIfDue(db, now), sweepIfDue(db, now)]);
    expect(runs.filter(Boolean)).toHaveLength(1);
    expect(await sweepIfDue(db, new Date(now.getTime() + 9 * 60_000))).toBe(false);
    expect(await sweepIfDue(db, new Date(now.getTime() + 10 * 60_000))).toBe(true);
    const [row] = await db.execute<{ n: number }>(sql`SELECT count(*)::int AS n FROM notification_sweep`).then((r) => r.rows);
    expect(row.n).toBe(1);
  });

  test("a user sees and opens only their own notifications", async () => {
    const a = await insertActor(db, "TEACHER");
    const b = await insertActor(db, "TEACHER");
    await notify(db, [a.id], { kind: "BONUS_APPROVED", title: "A", link: "/bonus", eventKey: `t:${randomUUID()}` });
    const [mine] = await inbox(a.id);

    expect(await openNotification(db, b, mine.id)).toBeNull();
    expect(await openNotification(db, a, mine.id)).toEqual({ link: "/bonus" });
    const [read] = await db.select().from(notification).where(and(eq(notification.id, mine.id), eq(notification.recipientUserId, a.id)));
    expect(read.readAt).not.toBeNull();
  });
});
