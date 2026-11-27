import ExcelJS from "exceljs";
import type { Db } from "@/lib/db";
import { classroom, enrollment, student } from "@/lib/db/schema";
import { generateCode } from "@/lib/codes";
import { activateCatalog, CATALOG_COLUMNS, createCatalogDraft, setPointRange } from "@/modules/catalog/service";
import { freshOpenYear, insertActor } from "./db";

export async function catalogWorkbook(rows: Record<string, string | number | undefined>[]) {
  const wb = new ExcelJS.Workbook();
  const sheet = wb.addWorksheet("Katalog");
  sheet.addRow(CATALOG_COLUMNS);
  rows.forEach((r) => sheet.addRow(CATALOG_COLUMNS.map((c) => r[c] ?? "")));
  return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
}

export const REFS = [
  { reference_code: "KTP-01", category: "kitap", reference_name: "Çocuk romanı", isbn: "978-975-07-0001-1", co2_kg: "2,5", water_liter: 120, energy_kwh: 3, waste_kg: "0.4" },
  { reference_code: "KYF-01", category: "clothing", reference_name: "Pamuklu tişört", clothing_type: "tişört", co2_kg: 7, water_liter: 2700, energy_kwh: 5, waste_kg: "0.2" },
  { reference_code: "KYF-02", category: "clothing", reference_name: "Kot pantolon", clothing_type: "pantolon", co2_kg: 33, water_liter: 3800, energy_kwh: 15, waste_kg: "0.6" },
];

/** An open year, one enrolled student, an active catalog and point ranges: everything an intake needs. */
export async function setupDesk(db: Db) {
  const { admin, year, school } = await freshOpenYear(db);
  const [cls] = await db.insert(classroom).values({ academicYearId: year.id, code: "2-A", teacherName: "Öğretmen" }).returning();
  const [st] = await db
    .insert(student)
    .values({
      schoolId: school.id,
      schoolNumber: crypto.randomUUID().slice(0, 8),
      firstName: "Ali",
      lastName: "Kaya",
      cardCode: generateCode("O"),
    })
    .returning();
  await db.insert(enrollment).values({ studentId: st.id, academicYearId: year.id, classroomId: cls.id });

  const draft = await createCatalogDraft(db, admin, "katalog.xlsx", await catalogWorkbook(REFS));
  await activateCatalog(db, admin, draft.versionId!);
  for (const code of ["KTP-01", "KYF-01", "KYF-02", "DIGER-KITAP"]) {
    await setPointRange(db, admin, code, { bringMin: 5, bringMax: 10, takeMin: 3, takeMax: 8 });
  }
  const staff = await insertActor(db, "PARENT");
  return { admin, staff, year, classroom: cls, student: st, versionId: draft.versionId! };
}
