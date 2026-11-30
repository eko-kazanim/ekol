import { and, asc, eq } from "drizzle-orm";
import { writeAudit } from "@/lib/audit";
import { user } from "@/lib/auth/schema";
import type { Db } from "@/lib/db";
import { DomainError } from "@/lib/errors";
import { authorize, type Actor } from "@/lib/policy";
import { classroom } from "./schema";

export async function listClassesWithTeachers(db: Db, actor: Actor, yearId: string) {
  authorize(actor, { type: "class.manage" });
  return db
    .select({
      id: classroom.id,
      code: classroom.code,
      teacherName: classroom.teacherName,
      teacherUserId: classroom.teacherUserId,
    })
    .from(classroom)
    .where(eq(classroom.academicYearId, yearId))
    .orderBy(asc(classroom.code));
}

export async function listTeacherAccounts(db: Db, actor: Actor) {
  authorize(actor, { type: "class.manage" });
  return db
    .select({ id: user.id, name: user.name, email: user.email })
    .from(user)
    .where(and(eq(user.role, "TEACHER"), eq(user.status, "ACTIVE")))
    .orderBy(asc(user.name));
}

// Linked by hand: the Excel teacher name and the account name may differ, so no automatic matching.
export async function setClassTeacher(db: Db, actor: Actor, classroomId: string, teacherUserId: string | null) {
  authorize(actor, { type: "class.manage" });
  if (teacherUserId) {
    const [teacher] = await db
      .select({ id: user.id })
      .from(user)
      .where(and(eq(user.id, teacherUserId), eq(user.role, "TEACHER"), eq(user.status, "ACTIVE")));
    if (!teacher) throw new DomainError("Seçilen kişi aktif bir öğretmen hesabı değil.");
  }
  const [before] = await db.select({ teacherUserId: classroom.teacherUserId }).from(classroom).where(eq(classroom.id, classroomId));
  if (!before) throw new DomainError("Sınıf bulunamadı.");
  await db.update(classroom).set({ teacherUserId }).where(eq(classroom.id, classroomId));
  await writeAudit(db, {
    actorUserId: actor.id,
    action: "classroom.set_teacher",
    entityType: "classroom",
    entityId: classroomId,
    before,
    after: { teacherUserId },
  });
}
