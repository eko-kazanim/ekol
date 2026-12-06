import { aliasedTable, and, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { writeAudit } from "@/lib/audit";
import { user } from "@/lib/auth/schema";
import type { Db } from "@/lib/db";
import { DomainError } from "@/lib/errors";
import { authorize, can, type Actor } from "@/lib/policy";
import { ecoLedger, pointLedger, type ecoRole } from "@/modules/ledgers/schema";
import { notify, usersWho } from "@/modules/notifications/service";
import { enrollment, student } from "@/modules/school/schema";
import { getOpenYear } from "@/modules/school/years";
import { correctionRequest, itemEvent, productItem, type ItemState } from "./schema";

// FA §6.1 / AC-14. A correction sets the item to a new state; the ledgers then get rows for the
// difference between what each student already holds for this item and what they should hold.
// One calculation covers every case: a wrong bringer or receiver, wrong points or eco values,
// and undoing a delivery or a drop. Ledgers stay append-only (AGENTS.md rule 1).

type Item = typeof productItem.$inferSelect;
type EcoRole = (typeof ecoRole.enumValues)[number];

const ECO_KEYS = ["co2Kg", "waterLiter", "energyKwh", "wasteKg"] as const;
const ECO_PATTERN = /^\d+(\.\d+)?$/;
// Eco values are numeric(12,3); integers of thousandths keep the arithmetic exact.
const milli = (v: string) => Math.round(Number(v) * 1000);
const fromMilli = (n: number) => (n / 1000).toFixed(3);

export const FIELD_LABELS: Record<keyof ItemState, string> = {
  name: "Ad",
  attributes: "Özellikler",
  broughtByStudentId: "Getiren öğrenci",
  receivedByStudentId: "Alan öğrenci",
  bringPoints: "Getirme puanı",
  takePoints: "Alma puanı",
  co2Kg: "CO₂e (kg)",
  waterLiter: "Su (L)",
  energyKwh: "Enerji (kWh)",
  wasteKg: "Atık (kg)",
  status: "Durum",
};

export function stateOf(item: Item): ItemState {
  return {
    name: item.name,
    attributes: item.attributes,
    broughtByStudentId: item.broughtByStudentId,
    receivedByStudentId: item.receivedByStudentId,
    bringPoints: item.bringPoints,
    takePoints: item.takePoints,
    co2Kg: item.co2Kg,
    waterLiter: item.waterLiter,
    energyKwh: item.energyKwh,
    wasteKg: item.wasteKg,
    status: item.status,
  };
}

// A comparable form of one field: "2.5" equals "2.500", attribute order does not matter.
function comparable(state: ItemState, key: keyof ItemState) {
  if ((ECO_KEYS as readonly string[]).includes(key)) return String(milli(state[key] as string));
  if (key === "attributes") return JSON.stringify(Object.entries(state.attributes).sort());
  return JSON.stringify(state[key]);
}

export const changedFields = (a: ItemState, b: ItemState) =>
  (Object.keys(FIELD_LABELS) as (keyof ItemState)[]).filter((k) => comparable(a, k) !== comparable(b, k));

/** The item's state after the proposal, checked against FA §6.1 and the delivery rules. */
async function nextState(db: Db, item: Item, proposal: Partial<ItemState>): Promise<ItemState> {
  const current = stateOf(item);
  const next: ItemState = { ...current, ...proposal, name: (proposal.name ?? current.name).trim() };
  if (proposal.status && proposal.status !== current.status) {
    // Only undoing is a correction; delivering or dropping has its own flow.
    if (proposal.status !== "IN_CENTER") throw new DomainError("Düzeltme yalnız teslimi veya düşmeyi geri alabilir.");
    next.receivedByStudentId = null;
  }
  if (!next.name) throw new DomainError("Ürün adı boş olamaz.");
  if (next.status === "DELIVERED" && !next.receivedByStudentId) throw new DomainError("Teslim edilmiş ürünün alan öğrencisi olmalı.");
  if (next.status !== "DELIVERED" && next.receivedByStudentId) throw new DomainError("Teslim edilmemiş ürünün alan öğrencisi olamaz.");
  if (next.receivedByStudentId === next.broughtByStudentId) throw new DomainError("Ürünü getiren öğrenci aynı ürünü alamaz.");

  const r = item.pointRange;
  if (!Number.isInteger(next.bringPoints) || next.bringPoints < r.bringMin || next.bringPoints > r.bringMax) {
    throw new DomainError(`Getirme puanı ${r.bringMin}–${r.bringMax} aralığında olmalı.`);
  }
  if (!Number.isInteger(next.takePoints) || next.takePoints < r.takeMin || next.takePoints > r.takeMax) {
    throw new DomainError(`Alma puanı ${r.takeMin}–${r.takeMax} aralığında olmalı.`);
  }
  if (ECO_KEYS.some((k) => !ECO_PATTERN.test(String(next[k]).trim()))) {
    throw new DomainError("Çevresel değerler 0 veya pozitif sayı olmalı.");
  }
  for (const k of ECO_KEYS) next[k] = fromMilli(milli(next[k]));

  const students = [next.broughtByStudentId, next.receivedByStudentId].filter((s): s is string => !!s);
  const enrolled = await db
    .select({ id: enrollment.studentId })
    .from(enrollment)
    .where(and(eq(enrollment.academicYearId, item.academicYearId), inArray(enrollment.studentId, students)));
  if (enrolled.length !== students.length) throw new DomainError("Öğrenci ürünün eğitim yılında kayıtlı değil.");

  if (changedFields(current, next).length === 0) throw new DomainError("Değişiklik yok.");
  return next;
}

async function lockItemInOpenYear(db: Db, itemId: string) {
  const [item] = await db.select().from(productItem).where(eq(productItem.id, itemId)).for("update");
  if (!item) throw new DomainError("Ürün bulunamadı.");
  const year = await getOpenYear(db);
  // AC-16: a closed year is a read-only archive.
  if (item.academicYearId !== year?.id) throw new DomainError("Ürün kapanmış bir eğitim yılına ait; düzeltilemez.");
  return item;
}

/** Writes the new state and the difference rows. The item row must already be locked. */
async function applyState(db: Db, actor: Actor, item: Item, next: ItemState, reason: string, requestId?: string) {
  const current = stateOf(item);
  const ids = [...new Set([current.broughtByStudentId, current.receivedByStudentId, next.broughtByStudentId, next.receivedByStudentId])].filter(
    (s): s is string => !!s,
  );
  // Same order everywhere, so two corrections touching the same students cannot deadlock.
  await db.select({ id: student.id }).from(student).where(inArray(student.id, ids)).orderBy(student.id).for("update");
  const classes = new Map(
    (
      await db
        .select({ studentId: enrollment.studentId, classroomId: enrollment.classroomId })
        .from(enrollment)
        .where(and(eq(enrollment.academicYearId, item.academicYearId), inArray(enrollment.studentId, ids)))
    ).map((e) => [e.studentId, e.classroomId]),
  );

  const heldPoints = await db
    .select({ studentId: pointLedger.studentId, points: sql<number>`sum(${pointLedger.points})::int` })
    .from(pointLedger)
    .where(eq(pointLedger.itemId, item.id))
    .groupBy(pointLedger.studentId);
  const owedPoints = new Map<string, number>([[next.broughtByStudentId, next.bringPoints]]);
  if (next.status === "DELIVERED") owedPoints.set(next.receivedByStudentId!, next.takePoints);

  const now = new Date();
  const base = { academicYearId: item.academicYearId, itemId: item.id, at: now };
  const pointRows = [...new Set([...owedPoints.keys(), ...heldPoints.map((h) => h.studentId)])]
    .map((studentId) => ({ studentId, points: (owedPoints.get(studentId) ?? 0) - (heldPoints.find((h) => h.studentId === studentId)?.points ?? 0) }))
    .filter((r) => r.points !== 0)
    .map((r) => ({ ...base, ...r, classroomId: classes.get(r.studentId)!, kind: "CORRECTION" as const, actorUserId: actor.id }));
  if (pointRows.length) await db.insert(pointLedger).values(pointRows);

  const heldEco = await db
    .select({
      studentId: ecoLedger.studentId,
      role: ecoLedger.role,
      co2Kg: sql<string>`sum(${ecoLedger.co2Kg})::text`,
      waterLiter: sql<string>`sum(${ecoLedger.waterLiter})::text`,
      energyKwh: sql<string>`sum(${ecoLedger.energyKwh})::text`,
      wasteKg: sql<string>`sum(${ecoLedger.wasteKg})::text`,
    })
    .from(ecoLedger)
    .where(eq(ecoLedger.itemId, item.id))
    .groupBy(ecoLedger.studentId, ecoLedger.role);
  const owedEco: { studentId: string; role: EcoRole }[] = [{ studentId: next.broughtByStudentId, role: "BRINGER" }];
  if (next.status === "DELIVERED") owedEco.push({ studentId: next.receivedByStudentId!, role: "RECEIVER" });
  const ecoKeys = new Map<string, { studentId: string; role: EcoRole }>();
  for (const k of [...owedEco, ...heldEco]) ecoKeys.set(`${k.studentId}:${k.role}`, { studentId: k.studentId, role: k.role });
  const ecoRows = [...ecoKeys.values()]
    .map(({ studentId, role }) => {
      const owed = owedEco.some((o) => o.studentId === studentId && o.role === role);
      const held = heldEco.find((h) => h.studentId === studentId && h.role === role);
      const delta = Object.fromEntries(ECO_KEYS.map((k) => [k, (owed ? milli(next[k]) : 0) - (held ? milli(held[k]) : 0)])) as Record<
        (typeof ECO_KEYS)[number],
        number
      >;
      return { studentId, role, delta };
    })
    .filter((r) => ECO_KEYS.some((k) => r.delta[k] !== 0))
    .map((r) => ({
      ...base,
      studentId: r.studentId,
      role: r.role,
      classroomId: classes.get(r.studentId)!,
      co2Kg: fromMilli(r.delta.co2Kg),
      waterLiter: fromMilli(r.delta.waterLiter),
      energyKwh: fromMilli(r.delta.energyKwh),
      wasteKg: fromMilli(r.delta.wasteKg),
    }));
  if (ecoRows.length) await db.insert(ecoLedger).values(ecoRows);

  const ecoChanged = ECO_KEYS.some((k) => milli(current[k]) !== milli(next[k]));
  await db
    .update(productItem)
    .set({ ...next, ecoEdited: item.ecoEdited || ecoChanged })
    .where(eq(productItem.id, item.id));
  await db.insert(itemEvent).values({
    itemId: item.id,
    type: "CORRECTION",
    category: item.category,
    academicYearId: item.academicYearId,
    actorUserId: actor.id,
    reason,
    at: now,
  });
  await writeAudit(db, {
    actorUserId: actor.id,
    action: "correction.apply",
    entityType: "product_item",
    entityId: item.id,
    before: current,
    after: requestId ? { ...next, correctionRequestId: requestId } : next,
    reason,
  });
}

const requireReason = (reason: string) => {
  const why = reason.trim();
  if (!why) throw new DomainError("Düzeltme gerekçesi zorunlu.");
  return why;
};

/** Direct correction: the creator while the item is in the centre, or a manager at any time. */
export async function correctItem(db: Db, actor: Actor, itemId: string, proposal: Partial<ItemState>, reason: string) {
  authorize(actor, { type: "item.work" });
  const why = requireReason(reason);
  await db.transaction(async (tx) => {
    const item = await lockItemInOpenYear(tx, itemId);
    authorize(actor, { type: "item.correct", createdBy: item.createdBy, inCenter: item.status === "IN_CENTER" });
    await applyState(tx, actor, item, await nextState(tx, item, proposal), why);
  });
}

/** A correction that waits for a manager; nothing changes until it is approved. */
export async function requestCorrection(db: Db, actor: Actor, itemId: string, proposal: Partial<ItemState>, reason: string) {
  authorize(actor, { type: "item.work" });
  const why = requireReason(reason);
  const item = await lockItemInOpenYear(db, itemId);
  const after = await nextState(db, item, proposal);
  const [pending] = await db
    .select({ id: correctionRequest.id })
    .from(correctionRequest)
    .where(and(eq(correctionRequest.itemId, itemId), eq(correctionRequest.status, "PENDING")));
  if (pending) throw new DomainError("Bu ürün için onay bekleyen bir düzeltme talebi var.");

  const [row] = await db
    .insert(correctionRequest)
    .values({ itemId, before: stateOf(item), after, reason: why, requestedBy: actor.id })
    .returning();
  await writeAudit(db, {
    actorUserId: actor.id,
    action: "correction.request",
    entityType: "correction_request",
    entityId: row.id,
    before: row.before,
    after: row.after,
    reason: why,
  });
  const approvers = (await usersWho(db, { type: "correction.approve" })).filter((id) => id !== actor.id);
  await notify(db, approvers, {
    kind: "CORRECTION_PENDING",
    title: `Düzeltme onayı bekliyor: ${item.code} · ${item.name}`,
    link: "/items/corrections",
    eventKey: `correction-pending:${row.id}`,
  });
  return row;
}

async function lockPendingRequest(db: Db, actor: Actor, id: string) {
  const [req] = await db
    .select()
    .from(correctionRequest)
    .where(and(eq(correctionRequest.id, id), eq(correctionRequest.status, "PENDING")))
    .for("update");
  if (!req) throw new DomainError("Bekleyen talep bulunamadı; başka biri karar vermiş olabilir.");
  if (req.requestedBy === actor.id) throw new DomainError("Kendi talebinize karar veremezsiniz.");
  return req;
}

/** AC-14: on approval the difference rows are written and the audit keeps old and new values. */
export async function approveCorrection(db: Db, actor: Actor, id: string) {
  authorize(actor, { type: "correction.approve" });
  await db.transaction(async (tx) => {
    const req = await lockPendingRequest(tx, actor, id);
    const item = await lockItemInOpenYear(tx, req.itemId);
    // The request was made against this state; if the item moved on, approving would overwrite that.
    if (changedFields(stateOf(item), req.before).length > 0) {
      throw new DomainError("Ürün kaydı talepten sonra değişti. Talebi reddedin; gerekirse yeni talep oluşturulsun.");
    }
    await applyState(tx, actor, item, await nextState(tx, item, req.after), req.reason, req.id);
    await tx.update(correctionRequest).set({ status: "APPROVED", decidedBy: actor.id, decidedAt: new Date() }).where(eq(correctionRequest.id, id));
    await notify(tx, [req.requestedBy], {
      kind: "CORRECTION_APPROVED",
      title: `Düzeltme talebin onaylandı: ${item.code} · ${item.name}`,
      link: `/items/${item.id}`,
      eventKey: `correction-decided:${req.id}`,
    });
  });
}

export async function rejectCorrection(db: Db, actor: Actor, id: string, reason: string) {
  authorize(actor, { type: "correction.approve" });
  const why = reason.trim();
  if (!why) throw new DomainError("Ret gerekçesi zorunlu.");
  await db.transaction(async (tx) => {
    const req = await lockPendingRequest(tx, actor, id);
    await tx
      .update(correctionRequest)
      .set({ status: "REJECTED", decidedBy: actor.id, decidedAt: new Date(), decisionReason: why })
      .where(eq(correctionRequest.id, id));
    await writeAudit(tx, { actorUserId: actor.id, action: "correction.reject", entityType: "correction_request", entityId: id, reason: why });
    const [item] = await tx.select({ code: productItem.code, name: productItem.name }).from(productItem).where(eq(productItem.id, req.itemId));
    await notify(tx, [req.requestedBy], {
      kind: "CORRECTION_REJECTED",
      title: `Düzeltme talebin reddedildi: ${item.code}. Gerekçe: ${why}`,
      link: `/items/${req.itemId}`,
      eventKey: `correction-decided:${req.id}`,
    });
  });
}

const requester = aliasedTable(user, "requester");

/** Managers see every request; other staff see their own. */
export async function listCorrectionRequests(db: Db, actor: Actor) {
  authorize(actor, { type: "item.work" });
  const manager = can(actor, { type: "correction.approve" });
  const rows = await db
    .select({
      id: correctionRequest.id,
      itemId: correctionRequest.itemId,
      code: productItem.code,
      itemName: productItem.name,
      before: correctionRequest.before,
      after: correctionRequest.after,
      reason: correctionRequest.reason,
      status: correctionRequest.status,
      requestedBy: correctionRequest.requestedBy,
      requestedAt: correctionRequest.requestedAt,
      requesterName: requester.name,
      deciderName: sql<string | null>`(SELECT name FROM "user" WHERE id = ${correctionRequest.decidedBy})`,
      decisionReason: correctionRequest.decisionReason,
    })
    .from(correctionRequest)
    .innerJoin(productItem, eq(productItem.id, correctionRequest.itemId))
    .innerJoin(requester, eq(requester.id, correctionRequest.requestedBy))
    .where(manager ? undefined : eq(correctionRequest.requestedBy, actor.id))
    .orderBy(desc(correctionRequest.requestedAt))
    .limit(100);
  const states: ItemState[] = rows.flatMap((r) => [r.before, r.after]);
  return { manager, rows, names: await studentNames(db, states) };
}

export async function pendingCorrectionCount(db: Db, actor: Actor) {
  if (!can(actor, { type: "correction.approve" })) return 0;
  const [{ n }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(correctionRequest)
    .where(and(eq(correctionRequest.status, "PENDING"), ne(correctionRequest.requestedBy, actor.id)));
  return n;
}

/** "Ad Soyad (okul no)" for every student a set of states mentions. */
export async function studentNames(db: Db, states: ItemState[]) {
  const ids = [...new Set(states.flatMap((s) => [s.broughtByStudentId, s.receivedByStudentId]))].filter((s): s is string => !!s);
  if (ids.length === 0) return {} as Record<string, string>;
  const rows = await db
    .select({ id: student.id, first: student.firstName, last: student.lastName, no: student.schoolNumber })
    .from(student)
    .where(inArray(student.id, ids));
  return Object.fromEntries(rows.map((r) => [r.id, `${r.first} ${r.last} (${r.no})`])) as Record<string, string>;
}

const actorUser = aliasedTable(user, "actor_user");

/** The item page: its state, history, any pending request and what the viewer may do. */
export async function getItemDetail(db: Db, actor: Actor, itemId: string) {
  authorize(actor, { type: "item.work" });
  const [item] = await db.select().from(productItem).where(eq(productItem.id, itemId));
  if (!item) return null;
  const [events, [pending], year] = await Promise.all([
    db
      .select({
        type: itemEvent.type,
        at: itemEvent.at,
        reason: itemEvent.reason,
        actorName: actorUser.name,
        studentFirst: student.firstName,
        studentLast: student.lastName,
      })
      .from(itemEvent)
      .innerJoin(actorUser, eq(actorUser.id, itemEvent.actorUserId))
      .leftJoin(student, eq(student.id, itemEvent.studentId))
      .where(eq(itemEvent.itemId, itemId))
      .orderBy(itemEvent.at),
    db
      .select({ id: correctionRequest.id, requestedAt: correctionRequest.requestedAt })
      .from(correctionRequest)
      .where(and(eq(correctionRequest.itemId, itemId), eq(correctionRequest.status, "PENDING"))),
    getOpenYear(db),
  ]);
  const ids = [item.broughtByStudentId, item.receivedByStudentId].filter((s): s is string => !!s);
  const people = await db.select({ id: student.id, schoolNumber: student.schoolNumber }).from(student).where(inArray(student.id, ids));
  const schoolNumber = (id: string | null) => people.find((p) => p.id === id)?.schoolNumber ?? "";
  const openYear = item.academicYearId === year?.id;
  return {
    item,
    names: await studentNames(db, [stateOf(item)]),
    schoolNumbers: { bringer: schoolNumber(item.broughtByStudentId), receiver: schoolNumber(item.receivedByStudentId) },
    events,
    pending: pending ?? null,
    openYear,
    canCorrect: openYear && can(actor, { type: "item.correct", createdBy: item.createdBy, inCenter: item.status === "IN_CENTER" }),
  };
}
