import { desc, eq, sql } from "drizzle-orm";
import { writeAudit } from "@/lib/audit";
import type { Db } from "@/lib/db";
import { DomainError } from "@/lib/errors";
import { authorize, type Actor } from "@/lib/policy";
import { foldTurkish } from "@/lib/search";
import { getOpenYear } from "@/modules/school/years";
import { goal, type GoalScope } from "./schema";

// Goal dates are whole days in Turkey time: [start 00:00, day after end 00:00).
const dayStart = (day: string) => sql`(${day}::date::timestamp AT TIME ZONE 'Europe/Istanbul')`;
const dayAfter = (day: string) => sql`((${day}::date + 1)::timestamp AT TIME ZONE 'Europe/Istanbul')`;

export type NewGoal = {
  scope: GoalScope;
  title: string;
  targetPoints: number;
  startsOn: string;
  endsOn: string;
  thresholdPercent: number;
};

export async function createGoal(db: Db, actor: Actor, input: NewGoal) {
  authorize(actor, { type: "goal.manage" });
  const year = await getOpenYear(db);
  if (!year) throw new DomainError("Açık eğitim yılı yok.");
  const title = input.title.trim();
  if (!title) throw new DomainError("Hedef adı girin.");
  if (!Number.isInteger(input.targetPoints) || input.targetPoints < 1) throw new DomainError("Hedef puan pozitif tam sayı olmalı.");
  if (!Number.isInteger(input.thresholdPercent) || input.thresholdPercent < 1 || input.thresholdPercent > 99) {
    throw new DomainError("Ara eşik 1 ile 99 arasında olmalı.");
  }
  if (input.startsOn > input.endsOn) throw new DomainError("Bitiş tarihi başlangıçtan önce olamaz.");
  if (input.startsOn < year.startsOn || input.endsOn > year.endsOn) {
    throw new DomainError(`Hedef tarihleri ${year.name} eğitim yılının içinde olmalı.`);
  }

  const [row] = await db
    .insert(goal)
    .values({ ...input, title, academicYearId: year.id, createdBy: actor.id })
    .returning();
  await writeAudit(db, { actorUserId: actor.id, action: "goal.create", entityType: "goal", entityId: row.id, after: input });
  return row;
}

export async function deleteGoal(db: Db, actor: Actor, id: string) {
  authorize(actor, { type: "goal.manage" });
  const [row] = await db.delete(goal).where(eq(goal.id, id)).returning();
  if (!row) throw new DomainError("Hedef bulunamadı.");
  await writeAudit(db, {
    actorUserId: actor.id,
    action: "goal.delete",
    entityType: "goal",
    entityId: id,
    before: { title: row.title, scope: row.scope, targetPoints: row.targetPoints },
  });
}

export async function listGoals(db: Db, actor: Actor, yearId: string) {
  authorize(actor, { type: "report.view" });
  return db.select().from(goal).where(eq(goal.academicYearId, yearId)).orderBy(desc(goal.endsOn), goal.title);
}

export type Goal = typeof goal.$inferSelect;
export type StudentIdentity = { firstName: string; lastName: string; schoolNumber: string };
export type ProgressRow = {
  id: string;
  name: string;
  // Set for student goals so public screens can mask; null for class goals.
  student: StudentIdentity | null;
  classCode: string | null;
  points: number;
  percent: number;
};
type ProgressSql = {
  id: string;
  name: string;
  first_name: string | null;
  last_name: string | null;
  school_number: string | null;
  class_code: string | null;
  points: number;
};

/**
 * FR-GL-04: who is approaching (threshold ≤ points < target) and who has achieved the goal.
 * Points earned inside the goal window from the append-only ledger; nothing is stored (FR-PT-09).
 * Class totals use the class written on each ledger row, so moved students' points stay put (BR-010).
 */
export async function goalProgress(db: Db, actor: Actor, g: Goal) {
  authorize(actor, { type: "report.view" });
  return computeGoalProgress(db, g);
}

// The compute* and rank* functions below do not authorize. Staff pages reach them through the
// authorizing wrappers; the public screen calls them only after verifying its device token.

export async function computeGoalProgress(db: Db, g: Goal) {
  // points * 100 >= target * threshold keeps the comparison in integers (no rounding at 75%).
  const minimum = sql`${g.targetPoints}::int * ${g.thresholdPercent}::int`;
  const window = sql`p.academic_year_id = ${g.academicYearId} AND p.at >= ${dayStart(g.startsOn)} AND p.at < ${dayAfter(g.endsOn)}`;

  const result =
    g.scope === "STUDENT"
      ? await db.execute<ProgressSql>(sql`
          SELECT s.id, s.first_name || ' ' || s.last_name AS name, s.first_name, s.last_name, s.school_number,
                 c.code AS class_code, sum(p.points)::int AS points
          FROM point_ledger p
          JOIN student s ON s.id = p.student_id
          LEFT JOIN enrollment e ON e.student_id = s.id AND e.academic_year_id = ${g.academicYearId}
          LEFT JOIN classroom c ON c.id = e.classroom_id
          WHERE ${window}
          GROUP BY s.id, s.first_name, s.last_name, s.school_number, c.code
          HAVING sum(p.points) * 100 >= ${minimum}
          ORDER BY points DESC, name`)
      : await db.execute<ProgressSql>(sql`
          SELECT c.id, c.code AS name, NULL AS first_name, NULL AS last_name, NULL AS school_number,
                 c.code AS class_code, sum(p.points)::int AS points
          FROM point_ledger p
          JOIN classroom c ON c.id = p.classroom_id
          WHERE ${window}
          GROUP BY c.id, c.code
          HAVING sum(p.points) * 100 >= ${minimum}
          ORDER BY points DESC, name`);

  const rows: ProgressRow[] = result.rows.map((r) => ({
    id: r.id,
    name: r.name,
    student: r.first_name === null ? null : { firstName: r.first_name, lastName: r.last_name!, schoolNumber: r.school_number! },
    classCode: r.class_code,
    points: r.points,
    percent: Math.floor((r.points * 100) / g.targetPoints),
  }));
  return {
    achieved: rows.filter((r) => r.points >= g.targetPoints),
    approaching: rows.filter((r) => r.points < g.targetPoints),
  };
}

const RANKING_LIMIT = 50;

/**
 * FR-GL-06: yearly student ranking. Equal points share a place and the next place follows
 * without a gap (1, 1, 2), per the school's decision. Places are computed over all enrolled
 * students before any search filter, so a searched student keeps their real place.
 */
export async function studentRanking(db: Db, actor: Actor, yearId: string, q?: string) {
  authorize(actor, { type: "report.view" });
  return rankStudents(db, yearId, { q });
}

/** With classroomId, places are counted within that class (the smart-board view). */
export async function rankStudents(db: Db, yearId: string, opts: { q?: string; classroomId?: string; limit?: number } = {}) {
  const term = opts.q?.trim();
  const filter = term
    ? sql`WHERE r.school_number = ${term} OR r.search_name LIKE ${`%${foldTurkish(term)}%`}`
    : sql``;
  const inClass = opts.classroomId ? sql`AND e.classroom_id = ${opts.classroomId}` : sql``;
  const result = await db.execute<{
    id: string;
    name: string;
    first_name: string;
    last_name: string;
    school_number: string;
    class_code: string;
    points: number;
    place: number;
  }>(sql`
    SELECT r.id, r.name, r.first_name, r.last_name, r.school_number, r.class_code, r.points, r.place FROM (
      SELECT s.id, s.first_name || ' ' || s.last_name AS name, s.first_name, s.last_name, s.school_number, s.search_name,
             c.code AS class_code, coalesce(t.points, 0)::int AS points,
             dense_rank() OVER (ORDER BY coalesce(t.points, 0) DESC)::int AS place
      FROM enrollment e
      JOIN student s ON s.id = e.student_id
      JOIN classroom c ON c.id = e.classroom_id
      LEFT JOIN (
        SELECT student_id, sum(points) AS points FROM point_ledger WHERE academic_year_id = ${yearId} GROUP BY student_id
      ) t ON t.student_id = s.id
      WHERE e.academic_year_id = ${yearId} ${inClass}
    ) r
    ${filter}
    ORDER BY r.place, r.last_name, r.name
    LIMIT ${opts.limit ?? RANKING_LIMIT}`);
  return result.rows;
}

/** Yearly class ranking by total points (FR-PT-08); student count and average are shown alongside. */
export async function classRanking(db: Db, actor: Actor, yearId: string) {
  authorize(actor, { type: "report.view" });
  return rankClasses(db, yearId);
}

export async function rankClasses(db: Db, yearId: string) {
  const result = await db.execute<{ id: string; code: string; points: number; students: number; average: string; place: number }>(sql`
    SELECT c.id, c.code, coalesce(t.points, 0)::int AS points, coalesce(n.students, 0)::int AS students,
           round(coalesce(t.points, 0)::numeric / greatest(coalesce(n.students, 0), 1), 1)::text AS average,
           dense_rank() OVER (ORDER BY coalesce(t.points, 0) DESC)::int AS place
    FROM classroom c
    LEFT JOIN (
      SELECT classroom_id, sum(points) AS points FROM point_ledger WHERE academic_year_id = ${yearId} GROUP BY classroom_id
    ) t ON t.classroom_id = c.id
    LEFT JOIN (
      SELECT classroom_id, count(*) AS students FROM enrollment WHERE academic_year_id = ${yearId} GROUP BY classroom_id
    ) n ON n.classroom_id = c.id
    WHERE c.academic_year_id = ${yearId}
    ORDER BY place, c.code`);
  return result.rows;
}

export function goalStatus(g: Goal, today: string) {
  if (today < g.startsOn) return "UPCOMING" as const;
  if (today > g.endsOn) return "ENDED" as const;
  return "ACTIVE" as const;
}
