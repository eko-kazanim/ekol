import ExcelJS from "exceljs";
import { sql } from "drizzle-orm";
import { writeAudit } from "@/lib/audit";
import type { Db } from "@/lib/db";
import { authorize, type Actor } from "@/lib/policy";
import { formatDateTime } from "@/lib/time";
import { safeCell } from "./excel";
import type { Cell } from "./types";

// Raw data export for admins (FA §8.1): one sheet per table for the chosen year, with codes and
// school numbers instead of internal ids so the file is usable on its own.
const SHEETS: { name: string; query: (yearId: string) => ReturnType<typeof sql> }[] = [
  {
    name: "Öğrenciler",
    query: (y) => sql`
      SELECT s.school_number, s.first_name, s.last_name, c.code AS class_code, s.card_code
      FROM enrollment e JOIN student s ON s.id = e.student_id JOIN classroom c ON c.id = e.classroom_id
      WHERE e.academic_year_id = ${y} ORDER BY c.code, s.last_name, s.first_name`,
  },
  {
    name: "Ürünler",
    query: (y) => sql`
      SELECT i.code, i.name, i.category, i.status, i.reference_code, i.bring_points, i.take_points,
             i.co2_kg, i.water_liter, i.energy_kwh, i.waste_kg, s.school_number AS brought_by, i.created_at
      FROM product_item i LEFT JOIN student s ON s.id = i.brought_by_student_id
      WHERE i.academic_year_id = ${y} ORDER BY i.created_at`,
  },
  {
    name: "Ürün hareketleri",
    query: (y) => sql`
      SELECT v.at, i.code AS item_code, v.type, v.category, s.school_number, c.code AS class_code, u.name AS actor, v.reason
      FROM item_event v JOIN product_item i ON i.id = v.item_id
      LEFT JOIN student s ON s.id = v.student_id LEFT JOIN classroom c ON c.id = v.classroom_id
      LEFT JOIN "user" u ON u.id = v.actor_user_id
      WHERE v.academic_year_id = ${y} ORDER BY v.at`,
  },
  {
    name: "Puan defteri",
    query: (y) => sql`
      SELECT p.at, s.school_number, c.code AS class_code, p.kind, p.points, i.code AS item_code, u.name AS actor
      FROM point_ledger p JOIN student s ON s.id = p.student_id JOIN classroom c ON c.id = p.classroom_id
      LEFT JOIN product_item i ON i.id = p.item_id LEFT JOIN "user" u ON u.id = p.actor_user_id
      WHERE p.academic_year_id = ${y} ORDER BY p.at`,
  },
  {
    name: "Eko defteri",
    query: (y) => sql`
      SELECT e.at, s.school_number, c.code AS class_code, e.role, i.code AS item_code, e.co2_kg, e.water_liter, e.energy_kwh, e.waste_kg
      FROM eco_ledger e JOIN student s ON s.id = e.student_id JOIN classroom c ON c.id = e.classroom_id
      JOIN product_item i ON i.id = e.item_id
      WHERE e.academic_year_id = ${y} ORDER BY e.at`,
  },
  {
    name: "Bonuslar",
    query: (y) => sql`
      SELECT b.proposed_at, s.school_number, b.points, b.reason, b.status, p.name AS proposer, d.name AS decider, b.decided_at, b.decision_reason
      FROM bonus_request b JOIN student s ON s.id = b.student_id
      JOIN "user" p ON p.id = b.proposed_by LEFT JOIN "user" d ON d.id = b.decided_by
      WHERE b.academic_year_id = ${y} ORDER BY b.proposed_at`,
  },
];

const cell = (v: unknown): Cell =>
  v === null || v === undefined ? null : v instanceof Date ? formatDateTime(v) : typeof v === "number" ? v : String(v);

export async function exportRawData(db: Db, actor: Actor, yearId: string): Promise<Buffer> {
  authorize(actor, { type: "data.export" });
  const workbook = new ExcelJS.Workbook();
  for (const s of SHEETS) {
    const { rows, fields } = await db.execute<Record<string, unknown>>(s.query(yearId));
    const sheet = workbook.addWorksheet(s.name);
    const keys = fields.map((f) => f.name);
    sheet.addRow(keys).font = { bold: true };
    for (const row of rows) sheet.addRow(keys.map((k) => safeCell(cell(row[k]))));
    sheet.columns.forEach((c) => (c.width = 16));
    sheet.views = [{ state: "frozen", ySplit: 1 }];
  }
  const file = Buffer.from(await workbook.xlsx.writeBuffer());
  await writeAudit(db, { actorUserId: actor.id, action: "data.export", entityType: "academic_year", entityId: yearId, after: { format: "xlsx" } });
  return file;
}
