import { and, count, desc, eq, gte, inArray, isNull, sql } from "drizzle-orm";
import { writeAudit } from "@/lib/audit";
import { generateCode, parseCode } from "@/lib/codes";
import type { Db } from "@/lib/db";
import { DomainError } from "@/lib/errors";
import { authorize, type Actor } from "@/lib/policy";
import { foldTurkish } from "@/lib/search";
import { CATEGORY_LABELS, getActiveCatalog } from "@/modules/catalog/service";
import {
  categorySetting,
  environmentalReference,
  productTypePointRange,
  type ProductCategory,
} from "@/modules/catalog/schema";
import { ecoLedger, pointLedger } from "@/modules/ledgers/schema";
import { enrollment, student } from "@/modules/school/schema";
import { getOpenYear } from "@/modules/school/years";
import { itemEvent, productItem, type ItemStatus } from "./schema";

export const STATUS_LABELS: Record<ItemStatus, string> = {
  IN_CENTER: "Merkezde",
  DELIVERED: "Öğrenciye verildi",
  DROPPED: "Merkezden çıkarıldı",
};

export type EcoValues = { co2Kg: string; waterLiter: string; energyKwh: string; wasteKg: string };

export type NewItem = {
  studentId: string;
  category: ProductCategory;
  name: string;
  attributes: Record<string, string>;
  referenceId: string;
  bringPoints: number;
  takePoints: number;
  // Set only when staff corrected the reference's values for this one item (FR-EC-04).
  eco?: EcoValues;
  // Already processed and stored by the caller (see photo.ts and lib/storage).
  photoKey?: string;
};

/** Monday 00:00 Europe/Istanbul of the week containing `now` (BR-011), computed in SQL. */
export const weekStart = (now: Date) =>
  sql`(date_trunc('week', ${now.toISOString()}::timestamptz AT TIME ZONE 'Europe/Istanbul') AT TIME ZONE 'Europe/Istanbul')`;

const ECO_PATTERN = /^\d+(\.\d+)?$/;

/**
 * FR-IT-01…03, AC-04/06/08. One transaction: the student row is locked so concurrent intakes
 * for the same student cannot both pass the weekly quota.
 */
export async function registerItem(db: Db, actor: Actor, input: NewItem, now = new Date()) {
  authorize(actor, { type: "item.work" });
  const name = input.name.trim();
  if (!name) throw new DomainError("Ürün adı girin.");
  if (input.eco && Object.values(input.eco).some((v) => !ECO_PATTERN.test(v))) {
    throw new DomainError("Çevresel değerler 0 veya pozitif sayı olmalı.");
  }

  const year = await getOpenYear(db);
  if (!year) throw new DomainError("Açık eğitim yılı yok.");
  const catalog = await getActiveCatalog(db);
  if (!catalog) throw new DomainError("Aktif çevresel katalog yok.");

  return db.transaction(async (tx) => {
    const [st] = await tx.select({ id: student.id }).from(student).where(eq(student.id, input.studentId)).for("update");
    if (!st) throw new DomainError("Öğrenci bulunamadı.");
    const [enr] = await tx
      .select({ classroomId: enrollment.classroomId })
      .from(enrollment)
      .where(and(eq(enrollment.studentId, st.id), eq(enrollment.academicYearId, year.id)));
    if (!enr) throw new DomainError("Öğrenci bu eğitim yılında kayıtlı değil.");

    const [ref] = await tx
      .select()
      .from(environmentalReference)
      .where(
        and(
          eq(environmentalReference.id, input.referenceId),
          eq(environmentalReference.catalogVersionId, catalog.id),
          eq(environmentalReference.category, input.category),
        ),
      );
    if (!ref) throw new DomainError("Seçilen referans aktif katalogda bu kategoride yok.");

    const [range] = await tx
      .select()
      .from(productTypePointRange)
      .where(
        and(eq(productTypePointRange.schoolId, catalog.schoolId), eq(productTypePointRange.referenceCode, ref.referenceCode)),
      );
    if (!range) throw new DomainError(`"${ref.name}" için puan aralığı tanımlı değil. Yöneticinize bildirin.`);

    // FR-PT-04: no exception to the range rule.
    if (!Number.isInteger(input.bringPoints) || input.bringPoints < range.bringMin || input.bringPoints > range.bringMax) {
      throw new DomainError(`Getirme puanı ${range.bringMin}–${range.bringMax} arasında olmalı.`);
    }
    if (!Number.isInteger(input.takePoints) || input.takePoints < range.takeMin || input.takePoints > range.takeMax) {
      throw new DomainError(`Alma puanı ${range.takeMin}–${range.takeMax} arasında olmalı.`);
    }

    const [setting] = await tx
      .select({ quota: categorySetting.weeklyBringQuota })
      .from(categorySetting)
      .where(and(eq(categorySetting.schoolId, catalog.schoolId), eq(categorySetting.category, input.category)));
    const [{ n }] = await tx
      .select({ n: count() })
      .from(itemEvent)
      .where(
        and(
          eq(itemEvent.studentId, st.id),
          eq(itemEvent.type, "BRING"),
          eq(itemEvent.category, input.category),
          gte(itemEvent.at, weekStart(now)),
        ),
      );
    if (setting && n >= setting.quota) {
      throw new DomainError(
        `Bu öğrenci bu hafta ${setting.quota} ${CATEGORY_LABELS[input.category].toLocaleLowerCase("tr")} getirdi; haftalık sınır doldu.`,
      );
    }

    const eco: EcoValues = input.eco ?? {
      co2Kg: ref.co2Kg,
      waterLiter: ref.waterLiter,
      energyKwh: ref.energyKwh,
      wasteKg: ref.wasteKg,
    };
    const [item] = await tx
      .insert(productItem)
      .values({
        code: generateCode("U"),
        schoolId: catalog.schoolId,
        academicYearId: year.id,
        category: input.category,
        name,
        attributes: input.attributes,
        referenceCode: ref.referenceCode,
        catalogVersionId: catalog.id,
        ...eco,
        ecoEdited: Boolean(input.eco),
        photoKey: input.photoKey ?? null,
        bringPoints: input.bringPoints,
        takePoints: input.takePoints,
        pointRange: { bringMin: range.bringMin, bringMax: range.bringMax, takeMin: range.takeMin, takeMax: range.takeMax },
        broughtByStudentId: st.id,
        createdBy: actor.id,
        createdAt: now,
      })
      .returning();

    const context = { studentId: st.id, classroomId: enr.classroomId, academicYearId: year.id };
    await tx.insert(itemEvent).values({ ...context, itemId: item.id, type: "BRING", category: item.category, actorUserId: actor.id, at: now });
    // BR-007: the bringer gets the points and the full eco value immediately.
    await tx.insert(pointLedger).values({ ...context, kind: "BRING", points: item.bringPoints, itemId: item.id, actorUserId: actor.id, at: now });
    await tx.insert(ecoLedger).values({ ...context, role: "BRINGER", itemId: item.id, ...eco, at: now });
    return item;
  });
}

// FR-IT-05/06, AC-15: dropping closes the item but keeps what the bringer already earned.
export async function dropItem(db: Db, actor: Actor, itemId: string, reason: string) {
  authorize(actor, { type: "item.work" });
  if (!reason.trim()) throw new DomainError("Düşme gerekçesi zorunlu.");
  const year = await getOpenYear(db);
  if (!year) throw new DomainError("Açık eğitim yılı yok.");

  await db.transaction(async (tx) => {
    const [item] = await tx
      .update(productItem)
      .set({ status: "DROPPED" })
      .where(and(eq(productItem.id, itemId), eq(productItem.status, "IN_CENTER")))
      .returning();
    if (!item) {
      const [current] = await tx.select({ status: productItem.status }).from(productItem).where(eq(productItem.id, itemId));
      throw new DomainError(current ? `Ürün "${STATUS_LABELS[current.status]}" durumunda; düşülemez.` : "Ürün bulunamadı.");
    }
    await tx.insert(itemEvent).values({
      itemId,
      type: "DROP",
      category: item.category,
      academicYearId: year.id,
      actorUserId: actor.id,
      reason: reason.trim(),
    });
    await writeAudit(tx, {
      actorUserId: actor.id,
      action: "item.drop",
      entityType: "product_item",
      entityId: itemId,
      before: { status: "IN_CENTER" },
      after: { status: "DROPPED" },
      reason: reason.trim(),
    });
  });
}

// Kural 5: a label leaves the pending list only when staff confirm it was printed.
export async function markLabelsPrinted(db: Db, actor: Actor, itemIds: string[]) {
  authorize(actor, { type: "item.work" });
  if (itemIds.length === 0) return;
  await db
    .update(productItem)
    .set({ labelPrintedAt: new Date() })
    .where(and(inArray(productItem.id, itemIds), isNull(productItem.labelPrintedAt)));
}

const LIST_LIMIT = 200;

export async function listItems(
  db: Db,
  actor: Actor,
  filter: { status?: ItemStatus; category?: ProductCategory; q?: string; pendingLabels?: boolean; broughtBy?: string; ids?: string[] },
) {
  authorize(actor, { type: "item.work" });
  const q = filter.q?.trim();
  const code = q ? parseCode(q, "U") : null;
  return db
    .select()
    .from(productItem)
    .where(
      and(
        filter.status ? eq(productItem.status, filter.status) : undefined,
        filter.category ? eq(productItem.category, filter.category) : undefined,
        filter.pendingLabels ? isNull(productItem.labelPrintedAt) : undefined,
        filter.broughtBy ? eq(productItem.broughtByStudentId, filter.broughtBy) : undefined,
        filter.ids ? inArray(productItem.id, filter.ids) : undefined,
        code
          ? eq(productItem.code, code)
          : q
            ? sql`lower(translate(${productItem.name}, 'ÇĞİIÖŞÜçğıöşü', 'CGIIOSUcgiosu')) like ${`%${foldTurkish(q)}%`}`
            : undefined,
      ),
    )
    .orderBy(desc(productItem.createdAt))
    .limit(LIST_LIMIT);
}

/** How many items the student brought this week per category, next to the quota (shown at the intake desk). */
export async function weeklyBringStatus(db: Db, actor: Actor, studentId: string, now = new Date()) {
  authorize(actor, { type: "item.work" });
  const counts = await db
    .select({ category: itemEvent.category, n: count() })
    .from(itemEvent)
    .where(and(eq(itemEvent.studentId, studentId), eq(itemEvent.type, "BRING"), gte(itemEvent.at, weekStart(now))))
    .groupBy(itemEvent.category);
  const settings = await db.select().from(categorySetting);
  return settings.map((s) => ({
    category: s.category,
    quota: s.weeklyBringQuota,
    used: counts.find((c) => c.category === s.category)?.n ?? 0,
  }));
}

/** FR-PR-04: one optional photo per item; a new one replaces the old. Returns the replaced key. */
export async function setItemPhoto(db: Db, actor: Actor, itemId: string, photoKey: string) {
  authorize(actor, { type: "item.work" });
  const [item] = await db.select({ photoKey: productItem.photoKey }).from(productItem).where(eq(productItem.id, itemId));
  if (!item) throw new DomainError("Ürün bulunamadı.");
  await db.update(productItem).set({ photoKey }).where(eq(productItem.id, itemId));
  return item.photoKey;
}

export async function getItemPhotoKey(db: Db, actor: Actor, itemId: string) {
  authorize(actor, { type: "item.work" });
  const [item] = await db.select({ photoKey: productItem.photoKey }).from(productItem).where(eq(productItem.id, itemId));
  return item?.photoKey ?? null;
}
