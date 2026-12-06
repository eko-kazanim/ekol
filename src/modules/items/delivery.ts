import { and, count, desc, eq, gte, inArray, isNull } from "drizzle-orm";
import { writeAudit } from "@/lib/audit";
import type { Db } from "@/lib/db";
import { DomainError } from "@/lib/errors";
import { authorize, type Actor } from "@/lib/policy";
import { categorySetting, type ProductCategory } from "@/modules/catalog/schema";
import { CATEGORY_LABELS } from "@/modules/catalog/service";
import { ecoLedger, pointLedger } from "@/modules/ledgers/schema";
import { enrollment, student } from "@/modules/school/schema";
import { getOpenYear } from "@/modules/school/years";
import { itemEvent, productItem, quotaException } from "./schema";
import { STATUS_LABELS, weekStart } from "./service";

async function takenThisWeek(db: Db, studentId: string, category: ProductCategory, now: Date) {
  const [{ n }] = await db
    .select({ n: count() })
    .from(itemEvent)
    .where(
      and(
        eq(itemEvent.studentId, studentId),
        eq(itemEvent.type, "DELIVER"),
        eq(itemEvent.category, category),
        gte(itemEvent.at, weekStart(now)),
      ),
    );
  return n;
}

async function takeQuota(db: Db, schoolId: string, category: ProductCategory) {
  const [setting] = await db
    .select({ quota: categorySetting.weeklyTakeQuota })
    .from(categorySetting)
    .where(and(eq(categorySetting.schoolId, schoolId), eq(categorySetting.category, category)));
  return setting?.quota ?? Infinity;
}

async function unusedException(db: Db, studentId: string, yearId: string, category: ProductCategory, lock = false) {
  const query = db
    .select({ id: quotaException.id })
    .from(quotaException)
    .where(
      and(
        eq(quotaException.studentId, studentId),
        eq(quotaException.academicYearId, yearId),
        eq(quotaException.category, category),
        isNull(quotaException.usedAt),
      ),
    )
    .orderBy(quotaException.createdAt)
    .limit(1);
  const [row] = await (lock ? query.for("update") : query);
  return row ?? null;
}

/** What the desk shows before confirming (§7.3 step 3). Read-only; deliverItem re-checks under lock. */
export async function previewDelivery(db: Db, actor: Actor, itemId: string, studentId: string, now = new Date()) {
  authorize(actor, { type: "item.work" });
  const year = await getOpenYear(db);
  if (!year) throw new DomainError("Açık eğitim yılı yok.");
  const [item] = await db.select().from(productItem).where(eq(productItem.id, itemId));
  if (!item) throw new DomainError("Ürün bulunamadı.");
  const [enr] = await db
    .select({ id: enrollment.id })
    .from(enrollment)
    .where(and(eq(enrollment.studentId, studentId), eq(enrollment.academicYearId, year.id)));

  return {
    inCenter: item.status === "IN_CENTER",
    enrolled: Boolean(enr),
    isBringer: item.broughtByStudentId === studentId,
    quota: {
      used: await takenThisWeek(db, studentId, item.category, now),
      limit: await takeQuota(db, item.schoolId, item.category),
      hasException: Boolean(await unusedException(db, studentId, year.id, item.category)),
    },
  };
}

export type Delivery = { itemId: string; studentId: string; exceptionReason?: string };

/**
 * FR-DL-01…06, AC-09/10/23. One transaction (AGENTS.md rule 2): the student row is locked so two
 * desks cannot both pass the weekly quota, and the status change is conditional so the same item
 * cannot be handed out twice.
 */
export async function deliverItem(db: Db, actor: Actor, input: Delivery, now = new Date()) {
  authorize(actor, { type: "item.work" });
  const exceptionReason = input.exceptionReason?.trim();
  if (exceptionReason) authorize(actor, { type: "quota.exception" });
  const year = await getOpenYear(db);
  if (!year) throw new DomainError("Açık eğitim yılı yok.");

  return db.transaction(async (tx) => {
    const [st] = await tx
      .select({ id: student.id, firstName: student.firstName, lastName: student.lastName })
      .from(student)
      .where(eq(student.id, input.studentId))
      .for("update");
    if (!st) throw new DomainError("Öğrenci bulunamadı.");
    const [enr] = await tx
      .select({ classroomId: enrollment.classroomId })
      .from(enrollment)
      .where(and(eq(enrollment.studentId, st.id), eq(enrollment.academicYearId, year.id)));
    if (!enr) throw new DomainError("Öğrenci bu eğitim yılında kayıtlı değil.");

    const [item] = await tx.select().from(productItem).where(eq(productItem.id, input.itemId));
    if (!item) throw new DomainError("Ürün bulunamadı.");
    if (item.status !== "IN_CENTER") {
      throw new DomainError(`Ürün "${STATUS_LABELS[item.status]}" durumunda; teslim edilemez.`);
    }
    // Manager decision: a student cannot take back what they brought (no bring/take point loop).
    if (item.broughtByStudentId === st.id) {
      throw new DomainError("Bu ürünü bu öğrenci getirdi; kendisi alamaz.");
    }

    const limit = await takeQuota(tx, item.schoolId, item.category);
    if ((await takenThisWeek(tx, st.id, item.category, now)) >= limit) {
      let exception = await unusedException(tx, st.id, year.id, item.category, true);
      if (!exception && exceptionReason) {
        [exception] = await tx
          .insert(quotaException)
          .values({ studentId: st.id, academicYearId: year.id, category: item.category, reason: exceptionReason, grantedBy: actor.id })
          .returning({ id: quotaException.id });
        await writeAudit(tx, {
          actorUserId: actor.id,
          action: "quota_exception.grant",
          entityType: "quota_exception",
          entityId: exception.id,
          after: { studentId: st.id, category: item.category },
          reason: exceptionReason,
        });
      }
      if (!exception) {
        throw new DomainError(
          `Bu öğrenci bu hafta ${limit} ${CATEGORY_LABELS[item.category].toLocaleLowerCase("tr")} aldı; haftalık sınır doldu. Yönetici gerekçeyle istisna verebilir.`,
        );
      }
      await tx
        .update(quotaException)
        .set({ usedAt: now, usedForItemId: item.id })
        .where(eq(quotaException.id, exception.id));
      await writeAudit(tx, {
        actorUserId: actor.id,
        action: "quota_exception.use",
        entityType: "quota_exception",
        entityId: exception.id,
        after: { itemId: item.id },
      });
    }

    const [updated] = await tx
      .update(productItem)
      .set({ status: "DELIVERED", receivedByStudentId: st.id })
      .where(and(eq(productItem.id, item.id), eq(productItem.status, "IN_CENTER")))
      .returning({ id: productItem.id });
    if (!updated) throw new DomainError("Ürün az önce başka bir işlemle merkezden çıktı.");

    const context = { studentId: st.id, classroomId: enr.classroomId, academicYearId: year.id };
    await tx.insert(itemEvent).values({ ...context, itemId: item.id, type: "DELIVER", category: item.category, actorUserId: actor.id, at: now });
    // BR-008: the receiver gets the take points and the full eco value; the school total counts
    // only BRINGER rows, so it does not grow again (BR-009).
    await tx.insert(pointLedger).values({ ...context, kind: "TAKE", points: item.takePoints, itemId: item.id, actorUserId: actor.id, at: now });
    await tx.insert(ecoLedger).values({
      ...context,
      role: "RECEIVER",
      itemId: item.id,
      co2Kg: item.co2Kg,
      waterLiter: item.waterLiter,
      energyKwh: item.energyKwh,
      wasteKg: item.wasteKg,
      at: now,
    });
    return { code: item.code, studentName: `${st.firstName} ${st.lastName}` };
  });
}

/** FR-DL-05: granted ahead of time by a manager when the desk is run by a parent. */
export async function grantQuotaException(
  db: Db,
  actor: Actor,
  input: { studentId: string; category: ProductCategory; reason: string },
) {
  authorize(actor, { type: "quota.exception" });
  const reason = input.reason.trim();
  if (!reason) throw new DomainError("Gerekçe zorunlu.");
  const year = await getOpenYear(db);
  if (!year) throw new DomainError("Açık eğitim yılı yok.");
  const [enr] = await db
    .select({ id: enrollment.id })
    .from(enrollment)
    .where(and(eq(enrollment.studentId, input.studentId), eq(enrollment.academicYearId, year.id)));
  if (!enr) throw new DomainError("Öğrenci bu eğitim yılında kayıtlı değil.");

  const [row] = await db
    .insert(quotaException)
    .values({ ...input, reason, academicYearId: year.id, grantedBy: actor.id })
    .returning();
  await writeAudit(db, {
    actorUserId: actor.id,
    action: "quota_exception.grant",
    entityType: "quota_exception",
    entityId: row.id,
    after: { studentId: input.studentId, category: input.category },
    reason,
  });
  return row;
}

export async function listQuotaExceptions(db: Db, actor: Actor) {
  authorize(actor, { type: "quota.exception" });
  return db
    .select({
      id: quotaException.id,
      category: quotaException.category,
      reason: quotaException.reason,
      createdAt: quotaException.createdAt,
      usedAt: quotaException.usedAt,
      firstName: student.firstName,
      lastName: student.lastName,
      schoolNumber: student.schoolNumber,
    })
    .from(quotaException)
    .innerJoin(student, eq(student.id, quotaException.studentId))
    .orderBy(desc(quotaException.createdAt))
    .limit(100);
}

/** Who received each delivered item and when, for the inventory list. */
export async function listRecipients(db: Db, actor: Actor, itemIds: string[]) {
  authorize(actor, { type: "item.work" });
  if (itemIds.length === 0) return new Map<string, { name: string; at: Date }>();
  const rows = await db
    .select({ itemId: itemEvent.itemId, at: itemEvent.at, firstName: student.firstName, lastName: student.lastName })
    .from(itemEvent)
    .innerJoin(student, eq(student.id, itemEvent.studentId))
    .where(and(eq(itemEvent.type, "DELIVER"), inArray(itemEvent.itemId, itemIds)))
    // An undone delivery can be followed by a new one; ordered so the latest wins in the map.
    .orderBy(itemEvent.at);
  return new Map(rows.map((r) => [r.itemId, { name: `${r.firstName} ${r.lastName}`, at: r.at }]));
}
