import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { describe, expect, test } from "vitest";
import { generateCode } from "@/lib/codes";
import { db } from "@/lib/db";
import { withIdempotency } from "@/lib/idempotency";
import { pointLedger } from "@/modules/ledgers/schema";
import { setClassTeacher } from "@/modules/school/classes";
import { classroom, enrollment, student } from "@/modules/school/schema";
import { insertActor } from "@/test/db";
import { setupDesk } from "@/test/desk";
import { bonusRequest } from "./schema";
import { approveBonus, proposeBonus, rejectBonus, updateBonusSettings } from "./service";

/** A class with a linked teacher, a second class without one, and the people who decide. */
async function bonusDesk() {
  const desk = await setupDesk(db);
  const teacher = await insertActor(db, "TEACHER");
  const oab = await insertActor(db, "OAB_ADMIN");
  await setClassTeacher(db, desk.admin, desk.classroom.id, teacher.id);
  await updateBonusSettings(db, desk.admin, { maxPerRequest: 10, maxPerStudentYear: 25 });

  const [otherClass] = await db.insert(classroom).values({ academicYearId: desk.year.id, code: "3-B", teacherName: "Başka" }).returning();
  const [otherStudent] = await db
    .insert(student)
    .values({ schoolId: desk.student.schoolId, schoolNumber: randomUUID().slice(0, 8), firstName: "Ece", lastName: "Su", cardCode: generateCode("O") })
    .returning();
  await db.insert(enrollment).values({ studentId: otherStudent.id, academicYearId: desk.year.id, classroomId: otherClass.id });
  return { ...desk, teacher, oab, otherStudent };
}

const bonusPoints = (requestId: string) =>
  db.select().from(pointLedger).where(and(eq(pointLedger.bonusRequestId, requestId), eq(pointLedger.kind, "BONUS")));

describe("AC-11 separation of duties", () => {
  test("the proposer cannot approve; a different approver's approval puts the points on the student and class", async () => {
    const { oab, admin, student: st, classroom: cls } = await bonusDesk();
    const req = await proposeBonus(db, oab, { studentId: st.id, points: 5, reason: "Gönüllü görev" });

    await expect(approveBonus(db, oab, req.id)).rejects.toThrow(/Kendi önerinize/);
    expect(await bonusPoints(req.id)).toHaveLength(0);

    await approveBonus(db, admin, req.id);
    const [row] = await bonusPoints(req.id);
    expect(row).toMatchObject({ studentId: st.id, classroomId: cls.id, points: 5 });
  });

  test("the database itself refuses a decision by the proposer", async () => {
    const { oab, student: st } = await bonusDesk();
    const req = await proposeBonus(db, oab, { studentId: st.id, points: 3, reason: "x yy" });
    await expect(
      db.update(bonusRequest).set({ status: "APPROVED", decidedBy: oab.id }).where(eq(bonusRequest.id, req.id)),
    ).rejects.toMatchObject({ cause: { message: expect.stringContaining("bonus_decider_not_proposer") } });
  });

  test("FR-BN-07 a rejection needs a reason, writes no points and keeps the reason", async () => {
    const { teacher, admin, student: st } = await bonusDesk();
    const req = await proposeBonus(db, teacher, { studentId: st.id, points: 4, reason: "Sınıf temizliği" });

    await expect(rejectBonus(db, admin, req.id, "  ")).rejects.toThrow(/gerekçesi zorunlu/);
    await rejectBonus(db, admin, req.id, "Bonusa uygun değil");
    const [row] = await db.select().from(bonusRequest).where(eq(bonusRequest.id, req.id));
    expect(row).toMatchObject({ status: "REJECTED", decisionReason: "Bonusa uygun değil", decidedBy: admin.id });
    expect(await bonusPoints(req.id)).toHaveLength(0);
    await expect(approveBonus(db, admin, req.id)).rejects.toThrow(/Bekleyen öneri bulunamadı/);
  });
});

describe("who may propose and approve", () => {
  test("a teacher proposes only for the linked class; a teacher cannot approve", async () => {
    const { teacher, student: own, otherStudent } = await bonusDesk();
    const req = await proposeBonus(db, teacher, { studentId: own.id, points: 2, reason: "Yardımseverlik" });
    await expect(proposeBonus(db, teacher, { studentId: otherStudent.id, points: 2, reason: "x yy" })).rejects.toThrow(/yetkiniz yok/);

    const otherTeacher = await insertActor(db, "TEACHER");
    await expect(approveBonus(db, otherTeacher, req.id)).rejects.toThrow(/yetkiniz yok/);
  });

  test("a parent can neither propose nor approve", async () => {
    const { staff, oab, student: st } = await bonusDesk();
    await expect(proposeBonus(db, staff, { studentId: st.id, points: 2, reason: "x yy" })).rejects.toThrow(/yetkiniz yok/);
    const req = await proposeBonus(db, oab, { studentId: st.id, points: 2, reason: "x yy" });
    await expect(approveBonus(db, staff, req.id)).rejects.toThrow(/yetkiniz yok/);
  });
});

describe("FR-BN-03 limits", () => {
  test("points per proposal are capped", async () => {
    const { oab, student: st } = await bonusDesk();
    await expect(proposeBonus(db, oab, { studentId: st.id, points: 11, reason: "x yy" })).rejects.toThrow(/1 ile 10/);
    await expect(proposeBonus(db, oab, { studentId: st.id, points: 0, reason: "x yy" })).rejects.toThrow(/1 ile 10/);
  });

  test("the yearly cap counts approved and pending proposals", async () => {
    const { oab, admin, student: st } = await bonusDesk();
    const a = await proposeBonus(db, oab, { studentId: st.id, points: 10, reason: "bir" });
    await approveBonus(db, admin, a.id);
    await proposeBonus(db, oab, { studentId: st.id, points: 10, reason: "iki" });
    await expect(proposeBonus(db, oab, { studentId: st.id, points: 6, reason: "üç" })).rejects.toThrow(/sınırı 25/);
    await expect(proposeBonus(db, oab, { studentId: st.id, points: 5, reason: "üç" })).resolves.toHaveProperty("id");
  });
});

describe("concurrency and retries", () => {
  test("two approvers approving at once: one BONUS row", async () => {
    const { teacher, admin, oab, student: st } = await bonusDesk();
    const req = await proposeBonus(db, teacher, { studentId: st.id, points: 5, reason: "x yy" });
    const results = await Promise.allSettled([approveBonus(db, admin, req.id), approveBonus(db, oab, req.id)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await bonusPoints(req.id)).toHaveLength(1);
  });

  test("NFR-REL-01 a repeated approval request approves once", async () => {
    const { teacher, admin, student: st } = await bonusDesk();
    const req = await proposeBonus(db, teacher, { studentId: st.id, points: 5, reason: "x yy" });
    const key = randomUUID();
    const submit = () => withIdempotency(db, key, admin.id, async (tx) => ({ id: (await approveBonus(tx, admin, req.id)).id }));
    expect(await submit()).toEqual(await submit());
    expect(await bonusPoints(req.id)).toHaveLength(1);
  });
});
