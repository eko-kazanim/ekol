import { randomUUID } from "node:crypto";
import ExcelJS from "exceljs";
import { and, eq } from "drizzle-orm";
import { describe, expect, test } from "vitest";
import { auditLog } from "@/lib/audit/schema";
import { generateCode } from "@/lib/codes";
import { db } from "@/lib/db";
import { ForbiddenError } from "@/lib/errors";
import { approveBonus, proposeBonus, rejectBonus, updateBonusSettings } from "@/modules/bonus/service";
import { environmentalReference } from "@/modules/catalog/schema";
import { deliverItem } from "@/modules/items/delivery";
import { registerItem } from "@/modules/items/service";
import { pointLedger } from "@/modules/ledgers/schema";
import { classroom, enrollment, student } from "@/modules/school/schema";
import { freshOpenYear, insertActor } from "@/test/db";
import { setupDesk } from "@/test/desk";
import { auditReport, bonusReport } from "./activity";
import { buildReportWorkbook, safeCell } from "./excel";
import { exportReport, parseFilters, runReport } from "./index";
import { studentReport } from "./people";
import { renderReportPdf } from "./pdf";
import { exportRawData } from "./raw";
import { inventoryReport, schoolReport } from "./school";
import type { ReportResult } from "./types";

const WEDNESDAY = new Date("2026-10-14T10:00:00+03:00");

/** A desk with a bringer, a receiver and a helper that registers t-shirts (6 bring / 4 take points). */
async function reportDesk() {
  const desk = await setupDesk(db);
  const [receiver] = await db
    .insert(student)
    .values({ schoolId: desk.student.schoolId, schoolNumber: randomUUID().slice(0, 8), firstName: "Can", lastName: "Er", cardCode: generateCode("O") })
    .returning();
  await db.insert(enrollment).values({ studentId: receiver.id, academicYearId: desk.year.id, classroomId: desk.classroom.id });
  const [ref] = await db
    .select({ id: environmentalReference.id })
    .from(environmentalReference)
    .where(and(eq(environmentalReference.catalogVersionId, desk.versionId), eq(environmentalReference.referenceCode, "KYF-01")));
  const bring = () =>
    registerItem(
      db,
      desk.staff,
      { studentId: desk.student.id, category: "clothing", name: "Tişört", attributes: {}, referenceId: ref.id, bringPoints: 6, takePoints: 4 },
      WEDNESDAY,
    );
  return { ...desk, receiver, bring };
}

const tile = (r: ReportResult, label: string) => r.summary.find((t) => t.label === label)?.value;

describe("reports", () => {
  test("FA §8.1 student report: the year total matches the ledger and 'all years' includes earlier years (FR-AY-07)", async () => {
    const { admin, student: st, year, bring } = await reportDesk();
    await bring();

    const thisYear = await runReport(db, admin, studentReport, { yearId: year.id, studentId: st.id });
    expect(tile(thisYear, "Seçilen dönem puanı")).toBe("6");

    // The next year: the same student in a new class earns 3 more points.
    const next = await freshOpenYear(db);
    const [cls] = await db.insert(classroom).values({ academicYearId: next.year.id, code: "3-A", teacherName: "Öğretmen" }).returning();
    await db.insert(enrollment).values({ studentId: st.id, academicYearId: next.year.id, classroomId: cls.id });
    await db.insert(pointLedger).values({ studentId: st.id, academicYearId: next.year.id, classroomId: cls.id, kind: "CORRECTION", points: 3, actorUserId: admin.id });

    const all = await runReport(db, admin, studentReport, { yearId: "all", studentId: st.id });
    expect(tile(all, "Seçilen dönem puanı")).toBe("9");
    expect(tile(all, "Okul hayatı toplamı")).toBe("9");
    expect(all.sections[0].rows.map((r) => [r.classes, r.total])).toEqual([
      ["2-A", 6],
      ["3-A", 3],
    ]);
  });

  test("BR-009 the school eco total does not grow when an item is delivered; inventory counts follow item state", async () => {
    const { admin, staff, receiver, year, bring } = await reportDesk();
    const first = await bring();
    await bring();

    const before = await runReport(db, admin, schoolReport, { yearId: year.id });
    expect(tile(before, "CO₂e")).toBe("14 kg");
    await deliverItem(db, staff, { itemId: first.id, studentId: receiver.id }, WEDNESDAY);
    const after = await runReport(db, admin, schoolReport, { yearId: year.id });
    expect(tile(after, "CO₂e")).toBe("14 kg");
    expect(tile(after, "Teslim edilen")).toBe("1");

    const inventory = await runReport(db, admin, inventoryReport, { yearId: year.id });
    expect([tile(inventory, "Toplam kayıt"), tile(inventory, "Merkezde"), tile(inventory, "Teslim edildi")]).toEqual(["2", "1", "1"]);
  });

  test("FA §8.1 bonus report counts proposals by status and sums approved points", async () => {
    const { admin, student: st, year } = await reportDesk();
    const oab = await insertActor(db, "OAB_ADMIN");
    await updateBonusSettings(db, admin, { maxPerRequest: 10, maxPerStudentYear: 50 });
    const a = await proposeBonus(db, oab, { studentId: st.id, points: 5, reason: "Gönüllü" });
    const b = await proposeBonus(db, oab, { studentId: st.id, points: 4, reason: "Yardım" });
    await proposeBonus(db, oab, { studentId: st.id, points: 2, reason: "Bekleyen" });
    await approveBonus(db, admin, a.id);
    await rejectBonus(db, admin, b.id, "Uygun değil");

    const r = await runReport(db, admin, bonusReport, { yearId: year.id });
    expect(r.summary.map((t) => t.value)).toEqual(["3", "1", "1", "1", "5"]);
  });

  test("the year filter accepts 'all' only for the student report", () => {
    expect(parseFilters(studentReport, { year: "all" }, "y").filters.yearId).toBe("all");
    expect(parseFilters(schoolReport, { year: "all" }, "y").filters.yearId).toBe("y");
    expect(parseFilters(studentReport, {}, "y").missing).toBe(true);
  });

  test("Excel cells that look like formulas are written as text", async () => {
    expect(safeCell("=1+1")).toBe("'=1+1");
    expect(safeCell("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(safeCell("-5")).toBe("'-5");
    expect(safeCell(-5)).toBe(-5);
    expect(safeCell("Ayşe")).toBe("Ayşe");

    const file = await buildReportWorkbook({
      title: "T",
      scope: "S",
      summary: [],
      sections: [{ title: "Liste", columns: [{ key: "a", label: "A" }], rows: [{ a: '=HYPERLINK("http://x","y")' }] }],
    });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(file as unknown as ArrayBuffer);
    const cell = wb.getWorksheet("Liste")!.getCell("A2");
    expect(cell.formula).toBeUndefined();
    expect(cell.value).toBe(`'=HYPERLINK("http://x","y")`);
  });

  test("the PDF renders Turkish text and CO₂", async () => {
    const pdf = await renderReportPdf({
      title: "Okul faaliyet raporu",
      scope: "Tüm kayıtlar",
      summary: [{ label: "CO₂e", value: "14 kg" }],
      sections: [{ title: "Öğrenciler", columns: [{ key: "n", label: "Ad" }, { key: "p", label: "Puan", numeric: true }], rows: [{ n: "Şükrü Işık", p: 12 }] }],
    });
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
  });

  test("a teacher cannot open the audit report or export raw data", async () => {
    const { year } = await reportDesk();
    const teacher = await insertActor(db, "TEACHER");
    await expect(runReport(db, teacher, auditReport, { yearId: year.id })).rejects.toThrow(ForbiddenError);
    await expect(exportRawData(db, teacher, year.id)).rejects.toThrow(ForbiddenError);
    await expect(runReport(db, teacher, schoolReport, { yearId: year.id })).resolves.toBeTruthy();
  });

  test("every report and raw data download is written to the audit log", async () => {
    const { admin, year, bring } = await reportDesk();
    await bring();

    await exportReport(db, admin, schoolReport, { yearId: year.id }, "xlsx");
    await exportReport(db, admin, schoolReport, { yearId: year.id }, "pdf");
    await exportRawData(db, admin, year.id);

    const rows = await db.select().from(auditLog).where(eq(auditLog.actorUserId, admin.id));
    const exports = rows.filter((r) => r.action === "report.export").map((r) => (r.after as { format: string }).format);
    expect(exports.sort()).toEqual(["pdf", "xlsx"]);
    expect(rows.filter((r) => r.action === "data.export" && r.entityId === year.id)).toHaveLength(1);
  });
});
