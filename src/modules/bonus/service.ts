import { aliasedTable, and, count, desc, eq, ne, sql } from "drizzle-orm";
import { writeAudit } from "@/lib/audit";
import { user } from "@/lib/auth/schema";
import type { Db } from "@/lib/db";
import { DomainError } from "@/lib/errors";
import { authorize, can, type Actor } from "@/lib/policy";
import { pointLedger } from "@/modules/ledgers/schema";
import { classroom, enrollment, student } from "@/modules/school/schema";
import { getOpenYear, getSchool } from "@/modules/school/years";
import { notify, usersWho } from "@/modules/notifications/service";
import { bonusRequest, bonusSetting, type BonusStatus } from "./schema";

export const BONUS_STATUS_LABELS: Record<BonusStatus, string> = {
  PENDING: "Onay bekliyor",
  APPROVED: "Onaylandı",
  REJECTED: "Reddedildi",
};

async function requireOpenYear(db: Db) {
  const year = await getOpenYear(db);
  if (!year) throw new DomainError("Açık eğitim yılı yok.");
  return year;
}

/** The student's class this year and the teacher account linked to it. */
async function studentClass(db: Db, studentId: string, yearId: string) {
  const [row] = await db
    .select({ classroomId: classroom.id, teacherUserId: classroom.teacherUserId })
    .from(enrollment)
    .innerJoin(classroom, eq(classroom.id, enrollment.classroomId))
    .where(and(eq(enrollment.studentId, studentId), eq(enrollment.academicYearId, yearId)));
  if (!row) throw new DomainError("Öğrenci bu eğitim yılında kayıtlı değil.");
  return row;
}

async function studentName(db: Db, studentId: string) {
  const [row] = await db.select({ first: student.firstName, last: student.lastName }).from(student).where(eq(student.id, studentId));
  return row ? `${row.first} ${row.last}` : "Öğrenci";
}

export async function getBonusSettings(db: Db) {
  const s = await getSchool(db);
  const [row] = await db.select().from(bonusSetting).where(eq(bonusSetting.schoolId, s.id));
  return row ?? { schoolId: s.id, maxPerRequest: 10, maxPerStudentYear: 50 };
}

async function bonusTotal(db: Db, studentId: string, yearId: string, status: BonusStatus) {
  const [{ total }] = await db
    .select({ total: sql<number>`coalesce(sum(${bonusRequest.points}), 0)::int` })
    .from(bonusRequest)
    .where(and(eq(bonusRequest.studentId, studentId), eq(bonusRequest.academicYearId, yearId), eq(bonusRequest.status, status)));
  return total;
}

export type NewBonus = { studentId: string; points: number; reason: string };

/** FR-BN-01…03: a proposal waits for a different approver; nothing reaches the ledger yet. */
export async function proposeBonus(db: Db, actor: Actor, input: NewBonus) {
  const year = await requireOpenYear(db);
  const cls = await studentClass(db, input.studentId, year.id);
  authorize(actor, { type: "bonus.propose", classTeacherUserId: cls.teacherUserId });

  const reason = input.reason.trim();
  if (!reason) throw new DomainError("Gerekçe zorunlu.");
  const settings = await getBonusSettings(db);
  if (!Number.isInteger(input.points) || input.points < 1 || input.points > settings.maxPerRequest) {
    throw new DomainError(`Bonus puan 1 ile ${settings.maxPerRequest} arasında olmalı.`);
  }
  // Pending proposals count too, so several open proposals cannot add up past the yearly limit.
  const used = (await bonusTotal(db, input.studentId, year.id, "APPROVED")) + (await bonusTotal(db, input.studentId, year.id, "PENDING"));
  if (used + input.points > settings.maxPerStudentYear) {
    throw new DomainError(
      `Bu öğrencinin bu yılki bonus sınırı ${settings.maxPerStudentYear}; onaylanan ve bekleyenlerle ${used} kullanıldı.`,
    );
  }

  const [row] = await db
    .insert(bonusRequest)
    .values({ studentId: input.studentId, academicYearId: year.id, points: input.points, reason, proposedBy: actor.id })
    .returning();
  await writeAudit(db, {
    actorUserId: actor.id,
    action: "bonus.propose",
    entityType: "bonus_request",
    entityId: row.id,
    after: { studentId: row.studentId, points: row.points },
    reason,
  });
  // FA §5.11: everyone who could decide, except the proposer, who cannot (AC-11).
  const approvers = (await usersWho(db, { type: "bonus.approve" })).filter((id) => id !== actor.id);
  await notify(db, approvers, {
    kind: "BONUS_PENDING",
    title: `Bonus onay bekliyor: ${await studentName(db, row.studentId)}, ${row.points} puan`,
    link: "/bonus",
    eventKey: `bonus-pending:${row.id}`,
  });
  return row;
}

async function lockPending(db: Db, actor: Actor, id: string) {
  const [req] = await db
    .select()
    .from(bonusRequest)
    .where(and(eq(bonusRequest.id, id), eq(bonusRequest.status, "PENDING")))
    .for("update");
  if (!req) throw new DomainError("Bekleyen öneri bulunamadı; başka biri karar vermiş olabilir.");
  if (req.proposedBy === actor.id) throw new DomainError("Kendi önerinize karar veremezsiniz.");
  return req;
}

/**
 * FR-BN-04…06, AC-11. The request row is locked, so two approvers cannot both approve it.
 * Points go to the student with their class at the moment of approval (BR-010).
 */
export async function approveBonus(db: Db, actor: Actor, id: string) {
  authorize(actor, { type: "bonus.approve" });
  return db.transaction(async (tx) => {
    const req = await lockPending(tx, actor, id);
    const year = await requireOpenYear(tx);
    if (req.academicYearId !== year.id) throw new DomainError("Öneri kapanmış bir eğitim yılına ait.");

    const settings = await getBonusSettings(tx);
    const approved = await bonusTotal(tx, req.studentId, year.id, "APPROVED");
    if (approved + req.points > settings.maxPerStudentYear) {
      throw new DomainError(`Onaylanırsa yıllık bonus sınırı (${settings.maxPerStudentYear}) aşılır.`);
    }
    const cls = await studentClass(tx, req.studentId, year.id);

    const now = new Date();
    await tx.update(bonusRequest).set({ status: "APPROVED", decidedBy: actor.id, decidedAt: now }).where(eq(bonusRequest.id, id));
    await tx.insert(pointLedger).values({
      studentId: req.studentId,
      academicYearId: year.id,
      classroomId: cls.classroomId,
      kind: "BONUS",
      points: req.points,
      bonusRequestId: req.id,
      actorUserId: actor.id,
      at: now,
    });
    await writeAudit(tx, { actorUserId: actor.id, action: "bonus.approve", entityType: "bonus_request", entityId: id });
    await notify(tx, [req.proposedBy], {
      kind: "BONUS_APPROVED",
      title: `Bonus önerin onaylandı: ${await studentName(tx, req.studentId)}, ${req.points} puan`,
      link: "/bonus",
      eventKey: `bonus-decided:${req.id}`,
    });
    return req;
  });
}

// FR-BN-07: a rejection needs a reason and stays in the history; no points are written.
export async function rejectBonus(db: Db, actor: Actor, id: string, reason: string) {
  authorize(actor, { type: "bonus.approve" });
  const why = reason.trim();
  if (!why) throw new DomainError("Ret gerekçesi zorunlu.");
  await db.transaction(async (tx) => {
    const req = await lockPending(tx, actor, id);
    await tx
      .update(bonusRequest)
      .set({ status: "REJECTED", decidedBy: actor.id, decidedAt: new Date(), decisionReason: why })
      .where(eq(bonusRequest.id, id));
    await writeAudit(tx, { actorUserId: actor.id, action: "bonus.reject", entityType: "bonus_request", entityId: id, reason: why });
    await notify(tx, [req.proposedBy], {
      kind: "BONUS_REJECTED",
      title: `Bonus önerin reddedildi: ${await studentName(tx, req.studentId)}. Gerekçe: ${why}`,
      link: "/bonus",
      eventKey: `bonus-decided:${req.id}`,
    });
  });
}

const proposer = aliasedTable(user, "proposer");

function bonusRows(db: Db) {
  return db
    .select({
      id: bonusRequest.id,
      points: bonusRequest.points,
      reason: bonusRequest.reason,
      status: bonusRequest.status,
      proposedAt: bonusRequest.proposedAt,
      decidedAt: bonusRequest.decidedAt,
      decisionReason: bonusRequest.decisionReason,
      studentName: sql<string>`${student.firstName} || ' ' || ${student.lastName}`,
      classCode: classroom.code,
      proposerName: proposer.name,
    })
    .from(bonusRequest)
    .innerJoin(student, eq(student.id, bonusRequest.studentId))
    .innerJoin(proposer, eq(proposer.id, bonusRequest.proposedBy))
    .leftJoin(enrollment, and(eq(enrollment.studentId, bonusRequest.studentId), eq(enrollment.academicYearId, bonusRequest.academicYearId)))
    .leftJoin(classroom, eq(classroom.id, enrollment.classroomId));
}

/** Pending proposals this approver may decide on (never their own). */
export async function listPendingForApprover(db: Db, actor: Actor) {
  authorize(actor, { type: "bonus.approve" });
  return bonusRows(db)
    .where(and(eq(bonusRequest.status, "PENDING"), ne(bonusRequest.proposedBy, actor.id)))
    .orderBy(bonusRequest.proposedAt);
}

export async function pendingBonusCount(db: Db, actor: Actor) {
  if (!can(actor, { type: "bonus.approve" })) return 0;
  const [{ n }] = await db
    .select({ n: count() })
    .from(bonusRequest)
    .where(and(eq(bonusRequest.status, "PENDING"), ne(bonusRequest.proposedBy, actor.id)));
  return n;
}

/** Approvers see all recent proposals; teachers see their own. */
export async function listRecentBonuses(db: Db, actor: Actor) {
  authorize(actor, { type: "bonus.view" });
  const mine = can(actor, { type: "bonus.approve" }) ? undefined : eq(bonusRequest.proposedBy, actor.id);
  return bonusRows(db).where(mine).orderBy(desc(bonusRequest.proposedAt)).limit(50);
}

/** Classes a teacher may propose for; null means any class (managers). */
export async function proposableClassIds(db: Db, actor: Actor, yearId: string): Promise<string[] | null> {
  authorize(actor, { type: "bonus.view" });
  if (actor.role !== "TEACHER") return null;
  const rows = await db
    .select({ id: classroom.id })
    .from(classroom)
    .where(and(eq(classroom.academicYearId, yearId), eq(classroom.teacherUserId, actor.id)));
  return rows.map((r) => r.id);
}

export async function updateBonusSettings(db: Db, actor: Actor, values: { maxPerRequest: number; maxPerStudentYear: number }) {
  authorize(actor, { type: "bonus.settings" });
  if (![values.maxPerRequest, values.maxPerStudentYear].every((v) => Number.isInteger(v) && v > 0)) {
    throw new DomainError("Sınırlar pozitif tam sayı olmalı.");
  }
  if (values.maxPerRequest > values.maxPerStudentYear) throw new DomainError("İşlem sınırı yıllık sınırdan büyük olamaz.");
  const before = await getBonusSettings(db);
  await db
    .insert(bonusSetting)
    .values({ schoolId: before.schoolId, ...values })
    .onConflictDoUpdate({ target: bonusSetting.schoolId, set: values });
  await writeAudit(db, {
    actorUserId: actor.id,
    action: "bonus_setting.update",
    entityType: "bonus_setting",
    entityId: before.schoolId,
    before: { maxPerRequest: before.maxPerRequest, maxPerStudentYear: before.maxPerStudentYear },
    after: values,
  });
}
