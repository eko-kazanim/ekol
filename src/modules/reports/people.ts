import { and, eq, sql } from "drizzle-orm";
import { formatDate, formatDateTime } from "@/lib/time";
import { goal } from "@/modules/goals/schema";
import { computeGoalProgress, rankClasses, rankStudents } from "@/modules/goals/service";
import { dateCond, POINT_KIND_LABELS, yearCond } from "./sql";
import { num, type ReportDef } from "./types";

const ECO_COLUMNS = [
  { key: "co2", label: "CO₂e kg", numeric: true },
  { key: "water", label: "Su L", numeric: true },
  { key: "energy", label: "Enerji kWh", numeric: true },
  { key: "waste", label: "Atık kg", numeric: true },
];

/**
 * Öğrenci başarı raporu. With "all years" it is the cumulative report card the school asked for
 * (each year on its own line plus the school-life total, FR-AY-07).
 */
export const studentReport: ReportDef = {
  key: "student",
  title: "Öğrenci başarı raporu",
  description: "Puan dökümü, yıllık ve okul hayatı toplamı, ekolojik katkı ve hedef durumu. \"Tüm yıllar\" seçilirse mezuniyet karnesi olur.",
  filters: ["student", "year", "dateRange"],
  requires: "student",
  async compute(db, f) {
    const sid = f.studentId!;
    const p = sql`p.student_id = ${sid} AND ${yearCond("p.academic_year_id", f)} AND ${dateCond("p.at", f)}`;

    const [info, byYear, lifetime, moves, eco, goals] = await Promise.all([
      db.execute<{ name: string; school_number: string }>(sql`
        SELECT first_name || ' ' || last_name AS name, school_number FROM student WHERE id = ${sid}`),
      db.execute<{ year: string; classes: string; bring: number; take: number; bonus: number; correction: number; total: number }>(sql`
        SELECT y.name AS year, string_agg(DISTINCT c.code, ', ') AS classes,
               coalesce(sum(p.points) FILTER (WHERE p.kind = 'BRING'), 0)::int AS bring,
               coalesce(sum(p.points) FILTER (WHERE p.kind = 'TAKE'), 0)::int AS take,
               coalesce(sum(p.points) FILTER (WHERE p.kind = 'BONUS'), 0)::int AS bonus,
               coalesce(sum(p.points) FILTER (WHERE p.kind = 'CORRECTION'), 0)::int AS correction,
               sum(p.points)::int AS total
        FROM point_ledger p
        JOIN academic_year y ON y.id = p.academic_year_id
        JOIN classroom c ON c.id = p.classroom_id
        WHERE ${p}
        GROUP BY y.id, y.name, y.starts_on
        ORDER BY y.starts_on`),
      db.execute<{ total: number }>(sql`SELECT coalesce(sum(points), 0)::int AS total FROM point_ledger WHERE student_id = ${sid}`),
      db.execute<{ at: string; year: string; kind: string; detail: string | null; class_code: string; points: number }>(sql`
        SELECT p.at, y.name AS year, p.kind, coalesce(i.code || ' · ' || i.name, b.reason) AS detail, c.code AS class_code, p.points
        FROM point_ledger p
        JOIN academic_year y ON y.id = p.academic_year_id
        JOIN classroom c ON c.id = p.classroom_id
        LEFT JOIN product_item i ON i.id = p.item_id
        LEFT JOIN bonus_request b ON b.id = p.bonus_request_id
        WHERE ${p}
        ORDER BY p.at DESC
        LIMIT 1000`),
      db.execute<{ role: string; co2: string; water: string; energy: string; waste: string }>(sql`
        SELECT role, sum(co2_kg)::text AS co2, sum(water_liter)::text AS water, sum(energy_kwh)::text AS energy, sum(waste_kg)::text AS waste
        FROM eco_ledger e
        WHERE e.student_id = ${sid} AND ${yearCond("e.academic_year_id", f)} AND ${dateCond("e.at", f)}
        GROUP BY role`),
      db.execute<{ title: string; target: number; starts_on: string; ends_on: string; threshold: number; points: number }>(sql`
        SELECT g.title, g.target_points AS target, g.starts_on, g.ends_on, g.threshold_percent AS threshold,
               coalesce((SELECT sum(points) FROM point_ledger p
                         WHERE p.student_id = ${sid} AND p.academic_year_id = g.academic_year_id
                           AND p.at >= (g.starts_on::timestamp AT TIME ZONE 'Europe/Istanbul')
                           AND p.at < ((g.ends_on + 1)::timestamp AT TIME ZONE 'Europe/Istanbul')), 0)::int AS points
        FROM goal g
        WHERE g.scope = 'STUDENT' AND ${yearCond("g.academic_year_id", f)}
        ORDER BY g.starts_on`),
    ]);
    const s = info.rows[0];
    const ecoRow = (role: string) => eco.rows.find((r) => r.role === role);

    return {
      title: "Öğrenci başarı raporu",
      scope: `${s?.name ?? "?"} · okul no ${s?.school_number ?? "?"}`,
      summary: [
        { label: "Öğrenci", value: `${s?.name ?? "?"} (${s?.school_number ?? "?"})` },
        { label: "Seçilen dönem puanı", value: num(byYear.rows.reduce((t, r) => t + r.total, 0), 0) },
        { label: "Okul hayatı toplamı", value: num(lifetime.rows[0].total, 0) },
        { label: "Getirdiği ürünlerin CO₂e katkısı", value: `${num(ecoRow("BRINGER")?.co2)} kg` },
      ],
      sections: [
        {
          title: "Yıllara göre puanlar",
          columns: [
            { key: "year", label: "Eğitim yılı" },
            { key: "classes", label: "Sınıf" },
            { key: "bring", label: "Getirme", numeric: true },
            { key: "take", label: "Alma", numeric: true },
            { key: "bonus", label: "Bonus", numeric: true },
            { key: "correction", label: "Düzeltme", numeric: true },
            { key: "total", label: "Toplam", numeric: true },
          ],
          rows: byYear.rows,
        },
        {
          title: "Ekolojik katkı",
          columns: [{ key: "role", label: "Katkı" }, ...ECO_COLUMNS],
          rows: (["BRINGER", "RECEIVER"] as const).map((role) => {
            const r = ecoRow(role);
            return {
              role: role === "BRINGER" ? "Getirdiği ürünler" : "Aldığı ürünler",
              co2: Number(r?.co2 ?? 0),
              water: Number(r?.water ?? 0),
              energy: Number(r?.energy ?? 0),
              waste: Number(r?.waste ?? 0),
            };
          }),
        },
        {
          title: "Öğrenci hedefleri",
          columns: [
            { key: "title", label: "Hedef" },
            { key: "dates", label: "Tarih" },
            { key: "target", label: "Hedef puan", numeric: true },
            { key: "points", label: "Kazandığı", numeric: true },
            { key: "state", label: "Durum" },
          ],
          rows: goals.rows.map((g) => ({
            title: g.title,
            dates: `${formatDate(g.starts_on)} – ${formatDate(g.ends_on)}`,
            target: g.target,
            points: g.points,
            state:
              g.points >= g.target ? "Hak kazandı" : g.points * 100 >= g.target * g.threshold ? "Hedefe yaklaştı" : "—",
          })),
        },
        {
          title: "Puan hareketleri",
          note: moves.rows.length === 1000 ? "İlk 1000 hareket gösteriliyor." : undefined,
          columns: [
            { key: "at", label: "Tarih" },
            { key: "year", label: "Yıl" },
            { key: "kind", label: "Tür" },
            { key: "detail", label: "Ayrıntı" },
            { key: "class_code", label: "Sınıf" },
            { key: "points", label: "Puan", numeric: true },
          ],
          rows: moves.rows.map((m) => ({ ...m, at: formatDateTime(m.at), kind: POINT_KIND_LABELS[m.kind] ?? m.kind })),
        },
      ],
    };
  },
};

/** Sınıf raporu: students' totals and places, the class's eco contribution and goal state. */
export const classReport: ReportDef = {
  key: "class",
  title: "Sınıf raporu",
  description: "Öğrenci puan toplamları ve sıraları, sınıfın ekolojik katkısı ve sınıf hedefleri.",
  filters: ["year", "classroom"],
  requires: "classroom",
  async compute(db, f) {
    const [cls] = (await db.execute<{ id: string; code: string; year_id: string; year: string }>(sql`
      SELECT c.id, c.code, c.academic_year_id AS year_id, y.name AS year
      FROM classroom c JOIN academic_year y ON y.id = c.academic_year_id WHERE c.id = ${f.classroomId!}`)).rows;
    const [students, classes, eco, goals] = await Promise.all([
      rankStudents(db, cls.year_id, { classroomId: cls.id, limit: 500 }),
      rankClasses(db, cls.year_id),
      db.execute<{ co2: string; water: string; energy: string; waste: string }>(sql`
        SELECT coalesce(sum(co2_kg), 0)::text AS co2, coalesce(sum(water_liter), 0)::text AS water,
               coalesce(sum(energy_kwh), 0)::text AS energy, coalesce(sum(waste_kg), 0)::text AS waste
        FROM eco_ledger WHERE classroom_id = ${cls.id}`),
      db.select().from(goal).where(and(eq(goal.academicYearId, cls.year_id), eq(goal.scope, "CLASS"))),
    ]);
    const own = classes.find((k) => k.id === cls.id);
    const e = eco.rows[0];
    const goalRows = await Promise.all(
      goals.map(async (g) => {
        const progress = await computeGoalProgress(db, g);
        const mine = [...progress.achieved, ...progress.approaching].find((r) => r.id === cls.id);
        return {
          title: g.title,
          dates: `${formatDate(g.startsOn)} – ${formatDate(g.endsOn)}`,
          target: g.targetPoints,
          percent: mine ? `%${mine.percent}` : `%${g.thresholdPercent} altında`,
          state: mine ? (mine.points >= g.targetPoints ? "Hak kazandı" : "Hedefe yaklaştı") : "—",
        };
      }),
    );

    return {
      title: "Sınıf raporu",
      scope: `${cls.code} · ${cls.year}`,
      summary: [
        { label: "Sınıf", value: cls.code },
        { label: "Okuldaki sırası", value: own ? `${own.place}. (${classes.length} sınıf)` : "—" },
        { label: "Sınıf puanı", value: num(own?.points ?? 0, 0) },
        { label: "Öğrenci sayısı", value: String(students.length) },
      ],
      sections: [
        {
          title: "Öğrenciler",
          columns: [
            { key: "place", label: "Sıra", numeric: true },
            { key: "school_number", label: "Okul no" },
            { key: "name", label: "Ad soyad" },
            { key: "points", label: "Puan", numeric: true },
          ],
          rows: students.map((s) => ({ place: s.place, school_number: s.school_number, name: s.name, points: s.points })),
        },
        {
          title: "Sınıfın ekolojik katkısı",
          columns: ECO_COLUMNS,
          rows: [{ co2: Number(e.co2), water: Number(e.water), energy: Number(e.energy), waste: Number(e.waste) }],
        },
        {
          title: "Sınıf hedefleri",
          columns: [
            { key: "title", label: "Hedef" },
            { key: "dates", label: "Tarih" },
            { key: "target", label: "Hedef puan", numeric: true },
            { key: "percent", label: "İlerleme" },
            { key: "state", label: "Durum" },
          ],
          rows: goalRows,
        },
      ],
    };
  },
};
