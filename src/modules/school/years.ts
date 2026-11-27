import { and, desc, eq } from "drizzle-orm";
import { writeAudit } from "@/lib/audit";
import type { Db } from "@/lib/db";
import { DomainError } from "@/lib/errors";
import { authorize, type Actor } from "@/lib/policy";
import { academicYear, school } from "./schema";

// MVP serves one school (seeded by migration 0005).
export async function getSchool(db: Db) {
  const [row] = await db.select().from(school).orderBy(school.createdAt).limit(1);
  if (!row) throw new Error("No school row; run the migrations.");
  return row;
}

export async function getOpenYear(db: Db) {
  const s = await getSchool(db);
  const [row] = await db
    .select()
    .from(academicYear)
    .where(and(eq(academicYear.schoolId, s.id), eq(academicYear.status, "OPEN")));
  return row ?? null;
}

export async function listYears(db: Db) {
  const s = await getSchool(db);
  return db.select().from(academicYear).where(eq(academicYear.schoolId, s.id)).orderBy(desc(academicYear.startsOn));
}

export type NewYear = { name: string; startsOn: string; endsOn: string };

// FR-AY-01. Only one year is open at a time; closing a year comes with FR-AY-06.
export async function createYear(db: Db, actor: Actor, input: NewYear) {
  authorize(actor, { type: "year.manage" });
  if (input.startsOn >= input.endsOn) throw new DomainError("Bitiş tarihi başlangıçtan sonra olmalı.");
  if (await getOpenYear(db)) throw new DomainError("Açık bir eğitim yılı zaten var.");

  const s = await getSchool(db);
  const [existing] = await db
    .select({ id: academicYear.id })
    .from(academicYear)
    .where(and(eq(academicYear.schoolId, s.id), eq(academicYear.name, input.name)));
  if (existing) throw new DomainError(`"${input.name}" adlı bir eğitim yılı zaten var.`);

  const [row] = await db
    .insert(academicYear)
    .values({ schoolId: s.id, name: input.name.trim(), startsOn: input.startsOn, endsOn: input.endsOn })
    .returning();
  await writeAudit(db, {
    actorUserId: actor.id,
    action: "year.create",
    entityType: "academic_year",
    entityId: row.id,
    after: { name: row.name, startsOn: row.startsOn, endsOn: row.endsOn },
  });
  return row;
}

// Default name and dates for the next year: 1 September – 30 June (FR-AY-01).
export function defaultYear(today = new Date()): NewYear {
  const startYear = today.getMonth() >= 6 ? today.getFullYear() : today.getFullYear() - 1;
  return {
    name: `${startYear}-${startYear + 1}`,
    startsOn: `${startYear}-09-01`,
    endsOn: `${startYear + 1}-06-30`,
  };
}
