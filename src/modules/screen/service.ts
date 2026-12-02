import { createHash, randomBytes } from "node:crypto";
import { and, asc, eq, gte, isNull, lte, sql } from "drizzle-orm";
import { writeAudit } from "@/lib/audit";
import type { Db } from "@/lib/db";
import { DomainError } from "@/lib/errors";
import { authorize, type Actor } from "@/lib/policy";
import { goal } from "@/modules/goals/schema";
import { computeGoalProgress, rankClasses, rankStudents, type StudentIdentity } from "@/modules/goals/service";
import { classroom } from "@/modules/school/schema";
import { getOpenYear, getSchool } from "@/modules/school/years";
import { maskInitials, maskNumber } from "./mask";
import { displayDevice, ecoEquivalent, screenSetting, type EcoMetric, type ScreenNameMode } from "./schema";

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

// ---------- Device and settings management (screen.manage) ----------

export async function createDevice(db: Db, actor: Actor, input: { name: string; classroomId?: string }) {
  authorize(actor, { type: "screen.manage" });
  const name = input.name.trim();
  if (!name) throw new DomainError("Ekran adı girin.");
  const s = await getSchool(db);
  const token = randomBytes(32).toString("base64url");
  const [device] = await db
    .insert(displayDevice)
    .values({ schoolId: s.id, name, classroomId: input.classroomId ?? null, tokenHash: hashToken(token), createdBy: actor.id })
    .returning();
  await writeAudit(db, {
    actorUserId: actor.id,
    action: "screen.create",
    entityType: "display_device",
    entityId: device.id,
    after: { name, classroomId: device.classroomId },
  });
  return { device, token };
}

export async function revokeDevice(db: Db, actor: Actor, id: string) {
  authorize(actor, { type: "screen.manage" });
  const [row] = await db
    .update(displayDevice)
    .set({ revokedAt: new Date() })
    .where(and(eq(displayDevice.id, id), isNull(displayDevice.revokedAt)))
    .returning({ id: displayDevice.id });
  if (!row) throw new DomainError("Ekran bulunamadı ya da zaten iptal edilmiş.");
  await writeAudit(db, { actorUserId: actor.id, action: "screen.revoke", entityType: "display_device", entityId: id });
}

export async function listDevices(db: Db, actor: Actor) {
  authorize(actor, { type: "screen.manage" });
  return db
    .select({
      id: displayDevice.id,
      name: displayDevice.name,
      classCode: classroom.code,
      createdAt: displayDevice.createdAt,
      lastSeenAt: displayDevice.lastSeenAt,
      revokedAt: displayDevice.revokedAt,
    })
    .from(displayDevice)
    .leftJoin(classroom, eq(classroom.id, displayDevice.classroomId))
    .orderBy(asc(displayDevice.revokedAt), asc(displayDevice.name));
}

export async function getNameMode(db: Db): Promise<ScreenNameMode> {
  const s = await getSchool(db);
  const [row] = await db.select().from(screenSetting).where(eq(screenSetting.schoolId, s.id));
  return row?.nameMode ?? "INITIALS";
}

export async function setNameMode(db: Db, actor: Actor, nameMode: ScreenNameMode) {
  authorize(actor, { type: "screen.manage" });
  const s = await getSchool(db);
  await db
    .insert(screenSetting)
    .values({ schoolId: s.id, nameMode })
    .onConflictDoUpdate({ target: screenSetting.schoolId, set: { nameMode } });
  await writeAudit(db, { actorUserId: actor.id, action: "screen.name_mode", entityType: "screen_setting", entityId: s.id, after: { nameMode } });
}

export async function listEquivalents(db: Db) {
  const s = await getSchool(db);
  return db.select().from(ecoEquivalent).where(eq(ecoEquivalent.schoolId, s.id));
}

export type EquivalentInput = { metric: EcoMetric; label: string; factor: string; source: string };

/** FR-EV-06. An empty label removes the row, so the screen falls back to standard units only. */
export async function setEquivalent(db: Db, actor: Actor, input: EquivalentInput) {
  authorize(actor, { type: "screen.manage" });
  const s = await getSchool(db);
  const label = input.label.trim();
  const source = input.source.trim();
  if (!label) {
    await db.delete(ecoEquivalent).where(and(eq(ecoEquivalent.schoolId, s.id), eq(ecoEquivalent.metric, input.metric)));
  } else {
    const factor = input.factor.trim().replace(",", ".");
    if (!/^\d+(\.\d+)?$/.test(factor) || Number(factor) <= 0) throw new DomainError("Katsayı pozitif bir sayı olmalı.");
    if (!source) throw new DomainError("Kaynak zorunlu; ekranda kaynağı belirtilmemiş karşılık gösterilmez.");
    await db
      .insert(ecoEquivalent)
      .values({ schoolId: s.id, metric: input.metric, label, factor, source })
      .onConflictDoUpdate({ target: [ecoEquivalent.schoolId, ecoEquivalent.metric], set: { label, factor, source } });
  }
  await writeAudit(db, {
    actorUserId: actor.id,
    action: "screen.equivalent",
    entityType: "eco_equivalent",
    entityId: input.metric,
    after: label ? { label, factor: input.factor, source } : null,
  });
}

// ---------- Public display (no login; the device token is the only key) ----------

const LAST_SEEN_EVERY_MS = 60_000;

/** Returns the device for a valid, unrevoked link and records that it is alive. */
export async function resolveDevice(db: Db, token: string, now = new Date()) {
  const [device] = await db
    .select()
    .from(displayDevice)
    .where(and(eq(displayDevice.tokenHash, hashToken(token)), isNull(displayDevice.revokedAt)));
  if (!device) return null;
  // The screen refreshes every 10 s; writing "last seen" once a minute is enough.
  if (!device.lastSeenAt || now.getTime() - device.lastSeenAt.getTime() > LAST_SEEN_EVERY_MS) {
    await db.update(displayDevice).set({ lastSeenAt: now }).where(eq(displayDevice.id, device.id));
  }
  return device;
}

export type EcoTotals = Record<EcoMetric, number>;

const todayInTurkey = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(new Date());

function masker(mode: ScreenNameMode) {
  return (s: StudentIdentity) => (mode === "NUMBER" ? maskNumber(s.schoolNumber) : maskInitials(s.firstName, s.lastName));
}

async function ecoTotals(db: Db, where: ReturnType<typeof sql>): Promise<EcoTotals> {
  const result = await db.execute<{ co2: string; water: string; energy: string; waste: string }>(sql`
    SELECT coalesce(sum(co2_kg), 0)::text AS co2, coalesce(sum(water_liter), 0)::text AS water,
           coalesce(sum(energy_kwh), 0)::text AS energy, coalesce(sum(waste_kg), 0)::text AS waste
    FROM eco_ledger WHERE ${where}`);
  const r = result.rows[0];
  return { co2Kg: Number(r.co2), waterLiter: Number(r.water), energyKwh: Number(r.energy), wasteKg: Number(r.waste) };
}

async function activeGoals(db: Db, yearId: string) {
  const today = todayInTurkey();
  return db
    .select()
    .from(goal)
    .where(and(eq(goal.academicYearId, yearId), lte(goal.startsOn, today), gte(goal.endsOn, today)))
    .orderBy(asc(goal.endsOn), asc(goal.title));
}

async function shared(db: Db) {
  const year = await getOpenYear(db);
  if (!year) return null;
  const [school, mode, equivalents] = await Promise.all([getSchool(db), getNameMode(db), listEquivalents(db)]);
  return {
    year,
    school,
    mask: masker(mode),
    equivalents: equivalents.map((e) => ({ metric: e.metric, label: e.label, factor: Number(e.factor), source: e.source })),
  };
}

const TOP_STUDENTS = 10;

/**
 * FA §8.2 school screen. Everything returned here is already masked or aggregated; the caller
 * may send it to the browser as is. No inventory list, no full names, no school numbers in
 * initials mode.
 */
export async function schoolScreenData(db: Db) {
  const base = await shared(db);
  if (!base) return null;
  const { year, school, mask, equivalents } = base;
  const y = year.id;

  const [eco, countsResult, students, classes, goals] = await Promise.all([
    // BR-009: the school total counts each item once, at intake.
    ecoTotals(db, sql`academic_year_id = ${y} AND role = 'BRINGER'`),
    db.execute<{ enrolled: number; active: number; brought: number; in_center: number; delivered: number }>(sql`
      SELECT
        (SELECT count(*) FROM enrollment WHERE academic_year_id = ${y})::int AS enrolled,
        (SELECT count(DISTINCT student_id) FROM item_event WHERE academic_year_id = ${y} AND type = 'BRING')::int AS active,
        (SELECT count(*) FROM product_item WHERE academic_year_id = ${y})::int AS brought,
        (SELECT count(*) FROM product_item WHERE school_id = ${school.id} AND status = 'IN_CENTER')::int AS in_center,
        (SELECT count(*) FROM item_event WHERE academic_year_id = ${y} AND type = 'DELIVER')::int AS delivered`),
    rankStudents(db, y, { limit: TOP_STUDENTS }),
    rankClasses(db, y),
    activeGoals(db, y),
  ]);

  const goalCards = await Promise.all(
    goals.map(async (g) => {
      const progress = await computeGoalProgress(db, g);
      const label = (r: (typeof progress.achieved)[number]) => ({
        label: r.student ? mask(r.student) : r.name,
        classCode: r.student ? r.classCode : null,
        percent: r.percent,
      });
      return {
        id: g.id,
        title: g.title,
        scope: g.scope,
        targetPoints: g.targetPoints,
        endsOn: g.endsOn,
        achieved: progress.achieved.map(label),
        approaching: progress.approaching.map(label),
      };
    }),
  );

  const c = countsResult.rows[0];
  return {
    schoolName: school.name,
    yearName: year.name,
    eco,
    equivalents,
    counts: { enrolled: c.enrolled, active: c.active, brought: c.brought, inCenter: c.in_center, delivered: c.delivered },
    topStudents: students.map((s) => ({
      place: s.place,
      label: mask({ firstName: s.first_name, lastName: s.last_name, schoolNumber: s.school_number }),
      classCode: s.class_code,
      points: s.points,
    })),
    classes: classes.map((k) => ({ place: k.place, code: k.code, points: k.points, students: k.students })),
    goals: goalCards,
  };
}

/** The smart-board view of one class: only that class's students appear. */
export async function classScreenData(db: Db, classroomId: string) {
  const base = await shared(db);
  if (!base) return null;
  const { year, mask, equivalents } = base;
  const [cls] = await db.select().from(classroom).where(and(eq(classroom.id, classroomId), eq(classroom.academicYearId, year.id)));
  if (!cls) return null;

  const [eco, students, classes, goals] = await Promise.all([
    // FR-EV-04: a class's contribution is its students' contribution rows (bringing and receiving).
    ecoTotals(db, sql`academic_year_id = ${year.id} AND classroom_id = ${cls.id}`),
    rankStudents(db, year.id, { classroomId: cls.id, limit: 60 }),
    rankClasses(db, year.id),
    activeGoals(db, year.id),
  ]);
  const own = classes.find((k) => k.id === cls.id);

  const goalCards = await Promise.all(
    goals.map(async (g) => {
      const progress = await computeGoalProgress(db, g);
      if (g.scope === "CLASS") {
        const mine = [...progress.achieved, ...progress.approaching].find((r) => r.id === cls.id);
        return { id: g.id, title: g.title, scope: g.scope, targetPoints: g.targetPoints, classPercent: mine?.percent ?? null, achieved: [], approaching: [] };
      }
      const inClass = (rows: typeof progress.achieved) =>
        rows.filter((r) => r.classCode === cls.code && r.student).map((r) => ({ label: mask(r.student!), percent: r.percent }));
      return {
        id: g.id,
        title: g.title,
        scope: g.scope,
        targetPoints: g.targetPoints,
        classPercent: null,
        achieved: inClass(progress.achieved),
        approaching: inClass(progress.approaching),
      };
    }),
  );

  return {
    classCode: cls.code,
    yearName: year.name,
    eco,
    equivalents,
    classPlace: own?.place ?? null,
    classPoints: own?.points ?? 0,
    classCount: classes.length,
    students: students.map((s) => ({
      place: s.place,
      label: mask({ firstName: s.first_name, lastName: s.last_name, schoolNumber: s.school_number }),
      points: s.points,
    })),
    goals: goalCards,
  };
}
