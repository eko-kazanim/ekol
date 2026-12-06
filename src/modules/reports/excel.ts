import ExcelJS from "exceljs";
import { formatDateTime } from "@/lib/time";
import type { Cell, ReportResult } from "./types";

// A cell starting with one of these may be run as a formula by Excel or LibreOffice
// (CSV/formula injection); a leading apostrophe makes it plain text.
const FORMULA_START = /^[=+\-@\t\r]/;
export const safeCell = (v: Cell) => (typeof v === "string" && FORMULA_START.test(v) ? `'${v}` : v);

// Sheet names: at most 31 characters, none of : \ / ? * [ ], unique within the workbook.
function sheetName(title: string, used: Set<string>) {
  const base = title.replace(/[:\\/?*[\]]/g, " ").slice(0, 28);
  let name = base;
  for (let i = 2; used.has(name.toLowerCase()); i++) name = `${base} ${i}`;
  used.add(name.toLowerCase());
  return name;
}

export async function buildReportWorkbook(report: ReportResult): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const used = new Set<string>();

  const summary = workbook.addWorksheet(sheetName("Özet", used));
  summary.addRow([safeCell(report.title)]).font = { bold: true, size: 14 };
  summary.addRow([safeCell(report.scope)]);
  summary.addRow([`Oluşturulma: ${formatDateTime(new Date())}`]);
  summary.addRow([]);
  for (const s of report.summary) summary.addRow([safeCell(s.label), safeCell(s.value)]);
  summary.getColumn(1).width = 32;
  summary.getColumn(2).width = 28;

  for (const section of report.sections) {
    const sheet = workbook.addWorksheet(sheetName(section.title, used));
    sheet.addRow(section.columns.map((c) => c.label)).font = { bold: true };
    for (const row of section.rows) sheet.addRow(section.columns.map((c) => safeCell(row[c.key] ?? null)));
    if (section.note) sheet.addRows([[], [section.note]]);
    sheet.columns.forEach((col, i) => {
      col.width = section.columns[i]?.numeric ? 12 : 22;
    });
    sheet.views = [{ state: "frozen", ySplit: 1 }];
  }

  return Buffer.from(await workbook.xlsx.writeBuffer());
}
