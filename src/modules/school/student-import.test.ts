import ExcelJS from "exceljs";
import { and, eq } from "drizzle-orm";
import { describe, expect, test } from "vitest";
import { parseCode } from "@/lib/codes";
import { db } from "@/lib/db";
import { insertActor } from "@/test/db";
import { academicYear, enrollment, student } from "./schema";
import {
  applyImportBatch,
  createImportBatch,
  IMPORT_COLUMNS,
  parseStudentWorkbook,
  previewImportBatch,
} from "./student-import";
import { createYear, getSchool } from "./years";

async function workbook(rows: (string | number)[][], header: readonly string[] = IMPORT_COLUMNS) {
  const wb = new ExcelJS.Workbook();
  const sheet = wb.addWorksheet("S");
  sheet.addRow([...header]);
  rows.forEach((r) => sheet.addRow(r));
  return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
}

// Each test gets its own open year in the seeded school; earlier ones are closed directly.
async function freshYear(name: string) {
  const s = await getSchool(db);
  await db
    .update(academicYear)
    .set({ status: "CLOSED" })
    .where(and(eq(academicYear.schoolId, s.id), eq(academicYear.status, "OPEN")));
  const admin = await insertActor(db, "SCHOOL_ADMIN");
  const year = await createYear(db, admin, { name, startsOn: "2026-09-01", endsOn: "2027-06-30" });
  return { admin, year };
}

let seq = 0;
const uniqueYear = () => `T${Date.now()}-${++seq}`;
const num = () => String(100000 + Math.floor(Math.random() * 899999));

describe("FR-AY-03 sheet validation", () => {
  test("a missing required column is reported on the header line", async () => {
    const { errors } = await parseStudentWorkbook(await workbook([], ["school_number", "first_name"]));
    expect(errors).toEqual([{ line: 1, message: expect.stringContaining("last_name") }]);
  });

  test("a duplicate school number is reported with the first line", async () => {
    const data = await workbook([
      ["630", "Ali", "Kaya", "2-A", "Ayşe Demir", ""],
      ["630", "Veli", "Kaya", "2-A", "Ayşe Demir", ""],
    ]);
    const { rows, errors } = await parseStudentWorkbook(data);
    expect(rows).toHaveLength(1);
    expect(errors).toEqual([{ line: 3, message: expect.stringContaining("2. satırda") }]);
  });

  test("two teachers for the same class is an error", async () => {
    const data = await workbook([
      ["1", "Ali", "Kaya", "2-A", "Ayşe Demir", ""],
      ["2", "Can", "Er", "2-a", "Fatma Ak", ""],
    ]);
    const { errors } = await parseStudentWorkbook(data);
    expect(errors).toEqual([{ line: 3, message: expect.stringContaining("Ayşe Demir") }]);
  });

  test("blank active means active, class codes are normalized, empty rows are skipped", async () => {
    const data = await workbook([
      [1, "Şükrü", "Işık", "2 - a", "Ayşe Demir", ""],
      ["", "", "", "", "", ""],
      [2, "Can", "Er", "2-A", "ayşe demir", "hayır"],
    ]);
    const { rows, errors } = await parseStudentWorkbook(data);
    expect(errors).toEqual([]);
    expect(rows.map((r) => [r.schoolNumber, r.classCode, r.active])).toEqual([
      ["1", "2-A", true],
      ["2", "2-A", false],
    ]);
  });
});

describe("AC-01 yearly import", () => {
  test("creates students, classes and enrollments; inactive rows are not enrolled", async () => {
    const { admin, year } = await freshYear(uniqueYear());
    const [a, b, c] = [num(), num(), num()];
    const data = await workbook([
      [a, "Ali", "Kaya", "2-A", "Ayşe Demir", ""],
      [b, "Can", "Er", "2-B", "Fatma Ak", ""],
      [c, "Ece", "Su", "2-B", "Fatma Ak", "hayır"],
    ]);
    const batchId = await createImportBatch(db, admin, "liste.xlsx", data);

    const { summary } = await previewImportBatch(db, admin, batchId);
    expect(summary).toMatchObject({ total: 3, created: 3, matched: 0, enrolled: 2, inactive: 1, classes: 2 });

    await applyImportBatch(db, admin, batchId);
    const enrolled = await db.select().from(enrollment).where(eq(enrollment.academicYearId, year.id));
    expect(enrolled).toHaveLength(2);
    const [st] = await db.select().from(student).where(eq(student.schoolNumber, a));
    expect(parseCode(st.cardCode, "O")).toBe(st.cardCode);
  });

  test("FR-AY-04 next year's import matches the same student and keeps the card code", async () => {
    const n = num();
    const first = await freshYear(uniqueYear());
    const b1 = await createImportBatch(db, first.admin, "y1.xlsx", await workbook([[n, "Ali", "Kaya", "2-A", "A", ""]]));
    await applyImportBatch(db, first.admin, b1);
    const [before] = await db.select().from(student).where(eq(student.schoolNumber, n));

    const second = await freshYear(uniqueYear());
    const b2 = await createImportBatch(db, second.admin, "y2.xlsx", await workbook([[n, "Ali", "Kaya", "3-A", "B", ""]]));
    expect((await previewImportBatch(db, second.admin, b2)).summary.matched).toBe(1);
    await applyImportBatch(db, second.admin, b2);

    const [after] = await db.select().from(student).where(eq(student.schoolNumber, n));
    expect(after.id).toBe(before.id);
    expect(after.cardCode).toBe(before.cardCode);
  });

  test("a sheet with errors cannot be applied", async () => {
    const { admin } = await freshYear(uniqueYear());
    const n = num();
    const data = await workbook([
      [n, "Ali", "Kaya", "2-A", "A", ""],
      [n, "Ali", "Kaya", "2-A", "A", ""],
    ]);
    const batchId = await createImportBatch(db, admin, "bad.xlsx", data);
    await expect(applyImportBatch(db, admin, batchId)).rejects.toThrow(/Hatalı satırlar/);
  });

  test("a year that already has students cannot be imported again", async () => {
    const { admin } = await freshYear(uniqueYear());
    const b1 = await createImportBatch(db, admin, "a.xlsx", await workbook([[num(), "Ali", "Kaya", "2-A", "A", ""]]));
    await applyImportBatch(db, admin, b1);
    await expect(
      createImportBatch(db, admin, "b.xlsx", await workbook([[num(), "Can", "Er", "2-A", "A", ""]])),
    ).rejects.toThrow(/zaten aktarılmış/);
  });

  test("a parent cannot import", async () => {
    await freshYear(uniqueYear());
    const parent = await insertActor(db, "PARENT");
    await expect(createImportBatch(db, parent, "x.xlsx", await workbook([]))).rejects.toThrow(/yetkiniz yok/);
  });
});

test("FR-AY-01 a second open year is rejected", async () => {
  const { admin } = await freshYear(uniqueYear());
  await expect(
    createYear(db, admin, { name: uniqueYear(), startsOn: "2027-09-01", endsOn: "2028-06-30" }),
  ).rejects.toThrow(/Açık bir eğitim yılı/);
});
