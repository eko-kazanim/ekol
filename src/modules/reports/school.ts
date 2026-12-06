import { sql } from "drizzle-orm";
import { formatDate } from "@/lib/time";
import { CATEGORY_LABELS, dateCond, STATUS_LABELS, yearCond } from "./sql";
import { num, type ReportDef } from "./types";

const MONTHS = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];
const monthLabel = (ym: string) => `${MONTHS[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;

/** Okul faaliyet raporu: deduplicated eco gain (BR-009), item flow and a month-by-month comparison. */
export const schoolReport: ReportDef = {
  key: "school",
  title: "Okul faaliyet raporu",
  description: "Okulun tekilleştirilmiş CO₂e, su, enerji ve atık kazanımı; ürün giriş, teslim ve düşme sayıları; aylık karşılaştırma.",
  filters: ["year", "dateRange", "category"],
  async compute(db, f) {
    const cat = f.category ? sql`AND category = ${f.category}` : sql``;
    const itemCat = f.category ? sql`AND i.category = ${f.category}` : sql``;
    const ev = sql`${yearCond("academic_year_id", f)} AND ${dateCond("at", f)} ${cat}`;
    // Each item counts once in the school total: only BRINGER rows (BR-009).
    const eco = sql`e.role = 'BRINGER' AND ${yearCond("e.academic_year_id", f)} AND ${dateCond("e.at", f)} ${itemCat}`;

    const [totals, counts, monthlyEvents, monthlyEco] = await Promise.all([
      db.execute<{ co2: string; water: string; energy: string; waste: string }>(sql`
        SELECT coalesce(sum(e.co2_kg), 0)::text AS co2, coalesce(sum(e.water_liter), 0)::text AS water,
               coalesce(sum(e.energy_kwh), 0)::text AS energy, coalesce(sum(e.waste_kg), 0)::text AS waste
        FROM eco_ledger e JOIN product_item i ON i.id = e.item_id WHERE ${eco}`),
      db.execute<{ brought: number; delivered: number; dropped: number; active: number }>(sql`
        SELECT count(*) FILTER (WHERE type = 'BRING')::int AS brought,
               count(*) FILTER (WHERE type = 'DELIVER')::int AS delivered,
               count(*) FILTER (WHERE type = 'DROP')::int AS dropped,
               count(DISTINCT student_id) FILTER (WHERE type = 'BRING')::int AS active
        FROM item_event WHERE ${ev}`),
      db.execute<{ month: string; brought: number; delivered: number; dropped: number }>(sql`
        SELECT to_char(at AT TIME ZONE 'Europe/Istanbul', 'YYYY-MM') AS month,
               count(*) FILTER (WHERE type = 'BRING')::int AS brought,
               count(*) FILTER (WHERE type = 'DELIVER')::int AS delivered,
               count(*) FILTER (WHERE type = 'DROP')::int AS dropped
        FROM item_event WHERE ${ev} GROUP BY 1`),
      db.execute<{ month: string; co2: string; water: string; energy: string; waste: string }>(sql`
        SELECT to_char(e.at AT TIME ZONE 'Europe/Istanbul', 'YYYY-MM') AS month,
               sum(e.co2_kg)::text AS co2, sum(e.water_liter)::text AS water, sum(e.energy_kwh)::text AS energy, sum(e.waste_kg)::text AS waste
        FROM eco_ledger e JOIN product_item i ON i.id = e.item_id WHERE ${eco} GROUP BY 1`),
    ]);
    const t = totals.rows[0];
    const c = counts.rows[0];
    const months = [...new Set([...monthlyEvents.rows, ...monthlyEco.rows].map((r) => r.month))].sort();

    return {
      title: "Okul faaliyet raporu",
      scope: describe(f),
      summary: [
        { label: "CO₂e", value: `${num(t.co2)} kg` },
        { label: "Su", value: `${num(t.water, 0)} L` },
        { label: "Enerji", value: `${num(t.energy)} kWh` },
        { label: "Atık", value: `${num(t.waste)} kg` },
        { label: "Gelen ürün", value: String(c.brought) },
        { label: "Teslim edilen", value: String(c.delivered) },
        { label: "Merkezden çıkarılan", value: String(c.dropped) },
        { label: "Ürün getiren öğrenci", value: String(c.active) },
      ],
      sections: [
        {
          title: "Aylık karşılaştırma",
          columns: [
            { key: "month", label: "Ay" },
            { key: "brought", label: "Gelen", numeric: true },
            { key: "delivered", label: "Teslim", numeric: true },
            { key: "dropped", label: "Çıkarılan", numeric: true },
            { key: "co2", label: "CO₂e kg", numeric: true },
            { key: "water", label: "Su L", numeric: true },
            { key: "energy", label: "Enerji kWh", numeric: true },
            { key: "waste", label: "Atık kg", numeric: true },
          ],
          rows: months.map((m) => {
            const e = monthlyEvents.rows.find((r) => r.month === m);
            const k = monthlyEco.rows.find((r) => r.month === m);
            return {
              month: monthLabel(m),
              brought: e?.brought ?? 0,
              delivered: e?.delivered ?? 0,
              dropped: e?.dropped ?? 0,
              co2: Number(k?.co2 ?? 0),
              water: Number(k?.water ?? 0),
              energy: Number(k?.energy ?? 0),
              waste: Number(k?.waste ?? 0),
            };
          }),
        },
      ],
    };
  },
};

const ITEM_LIMIT = 1000;

/** Ürün envanteri raporu: item records by category and state, plus the list. */
export const inventoryReport: ReportDef = {
  key: "inventory",
  title: "Ürün envanteri raporu",
  description: "Kategori ve duruma göre ürün kayıtları (Merkezde, Teslim edildi, Düşüldü) ve ürün listesi.",
  filters: ["year", "dateRange", "category", "status"],
  async compute(db, f) {
    const where = sql`${yearCond("i.academic_year_id", f)} AND ${dateCond("i.created_at", f)}
      ${f.category ? sql`AND i.category = ${f.category}` : sql``}
      ${f.status ? sql`AND i.status = ${f.status}` : sql``}`;
    const [matrix, items] = await Promise.all([
      db.execute<{ category: string; in_center: number; delivered: number; dropped: number; total: number }>(sql`
        SELECT i.category,
               count(*) FILTER (WHERE i.status = 'IN_CENTER')::int AS in_center,
               count(*) FILTER (WHERE i.status = 'DELIVERED')::int AS delivered,
               count(*) FILTER (WHERE i.status = 'DROPPED')::int AS dropped,
               count(*)::int AS total
        FROM product_item i WHERE ${where} GROUP BY i.category ORDER BY i.category`),
      db.execute<{ code: string; name: string; category: string; status: string; created_at: string; class_code: string | null }>(sql`
        SELECT i.code, i.name, i.category, i.status, i.created_at, c.code AS class_code
        FROM product_item i
        LEFT JOIN item_event b ON b.item_id = i.id AND b.type = 'BRING'
        LEFT JOIN classroom c ON c.id = b.classroom_id
        WHERE ${where}
        ORDER BY i.created_at DESC
        LIMIT ${ITEM_LIMIT}`),
    ]);
    const sum = (k: "in_center" | "delivered" | "dropped" | "total") => matrix.rows.reduce((t, r) => t + r[k], 0);

    return {
      title: "Ürün envanteri raporu",
      scope: describe(f),
      summary: [
        { label: "Toplam kayıt", value: String(sum("total")) },
        { label: "Merkezde", value: String(sum("in_center")) },
        { label: "Teslim edildi", value: String(sum("delivered")) },
        { label: "Düşüldü", value: String(sum("dropped")) },
      ],
      sections: [
        {
          title: "Kategori ve duruma göre",
          columns: [
            { key: "category", label: "Kategori" },
            { key: "in_center", label: "Merkezde", numeric: true },
            { key: "delivered", label: "Teslim edildi", numeric: true },
            { key: "dropped", label: "Düşüldü", numeric: true },
            { key: "total", label: "Toplam", numeric: true },
          ],
          rows: matrix.rows.map((r) => ({ ...r, category: CATEGORY_LABELS[r.category] ?? r.category })),
        },
        {
          title: "Ürünler",
          note: items.rows.length === ITEM_LIMIT ? `İlk ${ITEM_LIMIT} kayıt gösteriliyor; tamamı için ham veri dışa aktarmasını kullanın.` : undefined,
          columns: [
            { key: "code", label: "Kod" },
            { key: "name", label: "Ad" },
            { key: "category", label: "Kategori" },
            { key: "status", label: "Durum" },
            { key: "class_code", label: "Getiren sınıf" },
            { key: "created_at", label: "Giriş" },
          ],
          rows: items.rows.map((r) => ({
            ...r,
            category: CATEGORY_LABELS[r.category] ?? r.category,
            status: STATUS_LABELS[r.status] ?? r.status,
            created_at: formatDate(r.created_at),
          })),
        },
      ],
    };
  },
};

export function describe(f: { from?: string; to?: string; category?: string; status?: string }) {
  const parts = [];
  if (f.from || f.to) parts.push(`${f.from ? formatDate(f.from) : "…"} – ${f.to ? formatDate(f.to) : "…"}`);
  if (f.category) parts.push(CATEGORY_LABELS[f.category]);
  if (f.status) parts.push(STATUS_LABELS[f.status]);
  return parts.length ? parts.join(" · ") : "Tüm kayıtlar";
}
