import ExcelJS from "exceljs";
import { and, count, eq, inArray, sql } from "drizzle-orm";
import { writeAudit } from "@/lib/audit";
import { generateCode } from "@/lib/codes";
import type { Db } from "@/lib/db";
import { DomainError } from "@/lib/errors";
import { authorize, type Actor } from "@/lib/policy";
import { academicYear, classroom, enrollment, importBatch, student } from "./schema";
import { getOpenYear, getSchool } from "./years";

// FA Ek B.1 template columns.
export const IMPORT_COLUMNS = ["school_number", "first_name", "last_name", "class_code", "teacher_name", "active"] as const;
const REQUIRED = IMPORT_COLUMNS.filter((c) => c !== "active");

export type ImportRow = {
  line: number;
  schoolNumber: string;
  firstName: string;
  lastName: string;
  classCode: string;
  teacherName: string;
  active: boolean;
};
export type ImportError = { line: number; message: string };

const TRUE_VALUES = ["", "1", "true", "evet", "e", "aktif", "yes"];
const FALSE_VALUES = ["0", "false", "hayır", "hayir", "h", "pasif", "no"];

const clean = (value: string) => value.replace(/\s+/g, " ").trim();

/** Parses and validates the yearly student sheet (FR-AY-03). Never touches the database. */
export async function parseStudentWorkbook(data: ArrayBuffer): Promise<{ rows: ImportRow[]; errors: ImportError[] }> {
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(data);
  } catch {
    return { rows: [], errors: [{ line: 0, message: "Dosya okunamadı. Şablondaki .xlsx biçimini kullanın." }] };
  }
  const sheet = workbook.worksheets[0];
  if (!sheet) return { rows: [], errors: [{ line: 0, message: "Dosyada sayfa yok." }] };

  const header = new Map<string, number>();
  sheet.getRow(1).eachCell((cell, col) => header.set(clean(cell.text).toLowerCase(), col));
  const missing = REQUIRED.filter((c) => !header.has(c));
  if (missing.length) {
    return { rows: [], errors: [{ line: 1, message: `Eksik sütun: ${missing.join(", ")}` }] };
  }

  const rows: ImportRow[] = [];
  const errors: ImportError[] = [];
  const firstLineByNumber = new Map<string, number>();
  const teacherByClass = new Map<string, { teacher: string; line: number }>();

  sheet.eachRow((row, line) => {
    if (line === 1) return;
    const get = (col: string) => (header.has(col) ? clean(row.getCell(header.get(col)!).text) : "");
    const values = Object.fromEntries(IMPORT_COLUMNS.map((c) => [c, get(c)]));
    if (Object.values(values).every((v) => v === "")) return;

    const empty = REQUIRED.filter((c) => values[c] === "");
    if (empty.length) {
      errors.push({ line, message: `Boş zorunlu alan: ${empty.join(", ")}` });
      return;
    }

    const activeText = values.active.toLocaleLowerCase("tr");
    if (!TRUE_VALUES.includes(activeText) && !FALSE_VALUES.includes(activeText)) {
      errors.push({ line, message: `"active" değeri anlaşılamadı: ${values.active} (evet/hayır kullanın)` });
      return;
    }

    const schoolNumber = values.school_number;
    const seenAt = firstLineByNumber.get(schoolNumber);
    if (seenAt) {
      errors.push({ line, message: `Okul numarası ${schoolNumber} ${seenAt}. satırda da var.` });
      return;
    }
    firstLineByNumber.set(schoolNumber, line);

    const classCode = values.class_code.toLocaleUpperCase("tr").replace(/\s*-\s*/g, "-");
    const known = teacherByClass.get(classCode);
    if (known && known.teacher.toLocaleLowerCase("tr") !== values.teacher_name.toLocaleLowerCase("tr")) {
      errors.push({
        line,
        message: `${classCode} sınıfının öğretmeni ${known.line}. satırda "${known.teacher}" olarak yazılmış.`,
      });
      return;
    }
    if (!known) teacherByClass.set(classCode, { teacher: values.teacher_name, line });

    rows.push({
      line,
      schoolNumber,
      firstName: values.first_name,
      lastName: values.last_name,
      classCode,
      teacherName: teacherByClass.get(classCode)!.teacher,
      active: TRUE_VALUES.includes(activeText),
    });
  });

  if (rows.length === 0 && errors.length === 0) errors.push({ line: 0, message: "Dosyada öğrenci satırı yok." });
  return { rows, errors };
}

export async function buildTemplate(): Promise<ArrayBuffer> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Öğrenciler");
  sheet.addRow([...IMPORT_COLUMNS]);
  sheet.addRow(["630", "Ayşe", "Yılmaz", "2-A", "Fatma Demir", "evet"]);
  sheet.getRow(1).font = { bold: true };
  sheet.columns.forEach((c) => (c.width = 18));
  return workbook.xlsx.writeBuffer() as Promise<ArrayBuffer>;
}

async function requireImportableYear(db: Db) {
  const year = await getOpenYear(db);
  if (!year) throw new DomainError("Önce bir eğitim yılı açın.");
  const [{ n }] = await db.select({ n: count() }).from(enrollment).where(eq(enrollment.academicYearId, year.id));
  if (n > 0) throw new DomainError(`${year.name} yılına öğrenciler zaten aktarılmış.`);
  return year;
}

// Step 1 of AD-15: upload + validate. The batch waits for confirmation.
export async function createImportBatch(db: Db, actor: Actor, fileName: string, data: ArrayBuffer) {
  authorize(actor, { type: "student.import" });
  const year = await requireImportableYear(db);
  const { rows, errors } = await parseStudentWorkbook(data);
  const [batch] = await db
    .insert(importBatch)
    .values({ academicYearId: year.id, fileName, rows, errors, uploadedBy: actor.id })
    .returning({ id: importBatch.id });
  return batch.id;
}

async function loadPendingBatch(db: Db, batchId: string, lock = false) {
  const query = db
    .select()
    .from(importBatch)
    .where(and(eq(importBatch.id, batchId), eq(importBatch.status, "PENDING")));
  const [batch] = await (lock ? query.for("update") : query);
  if (!batch) throw new DomainError("Bekleyen içe aktarma bulunamadı.");
  return { ...batch, rows: batch.rows as ImportRow[], errors: batch.errors as ImportError[] };
}

// Step 2: what confirming would do (AC-01).
export async function previewImportBatch(db: Db, actor: Actor, batchId: string) {
  authorize(actor, { type: "student.import" });
  const batch = await loadPendingBatch(db, batchId);
  const [year] = await db.select().from(academicYear).where(eq(academicYear.id, batch.academicYearId));
  const s = await getSchool(db);

  const numbers = batch.rows.map((r) => r.schoolNumber);
  const existing = numbers.length
    ? await db
        .select({ schoolNumber: student.schoolNumber })
        .from(student)
        .where(and(eq(student.schoolId, s.id), inArray(student.schoolNumber, numbers)))
    : [];

  return {
    batch,
    year,
    summary: {
      total: batch.rows.length,
      matched: existing.length,
      created: batch.rows.length - existing.length,
      enrolled: batch.rows.filter((r) => r.active).length,
      inactive: batch.rows.filter((r) => !r.active).length,
      classes: new Set(batch.rows.map((r) => r.classCode)).size,
    },
  };
}

// Step 3: apply in one transaction. Students are matched across years by school number (FR-AY-04).
export async function applyImportBatch(db: Db, actor: Actor, batchId: string) {
  authorize(actor, { type: "student.import" });
  return db.transaction(async (tx) => {
    const batch = await loadPendingBatch(tx, batchId, true);
    if (batch.errors.length) throw new DomainError("Hatalı satırlar düzeltilmeden aktarım yapılamaz.");
    const year = await requireImportableYear(tx);
    if (year.id !== batch.academicYearId) throw new DomainError("Bu dosya başka bir eğitim yılı için yüklenmiş.");
    const s = await getSchool(tx);

    const classes = new Map<string, string>();
    for (const r of batch.rows) if (!classes.has(r.classCode)) classes.set(r.classCode, r.teacherName);
    const classRows = await tx
      .insert(classroom)
      .values([...classes].map(([code, teacherName]) => ({ academicYearId: year.id, code, teacherName })))
      .returning({ id: classroom.id, code: classroom.code });
    const classId = new Map(classRows.map((c) => [c.code, c.id]));

    // Existing students keep their id and card code; names are refreshed from the sheet.
    const studentRows = await tx
      .insert(student)
      .values(
        batch.rows.map((r) => ({
          schoolId: s.id,
          schoolNumber: r.schoolNumber,
          firstName: r.firstName,
          lastName: r.lastName,
          cardCode: generateCode("O"),
        })),
      )
      .onConflictDoUpdate({
        target: [student.schoolId, student.schoolNumber],
        set: { firstName: sql`excluded.first_name`, lastName: sql`excluded.last_name` },
      })
      .returning({ id: student.id, schoolNumber: student.schoolNumber });
    const studentId = new Map(studentRows.map((st) => [st.schoolNumber, st.id]));

    const active = batch.rows.filter((r) => r.active);
    if (active.length) {
      await tx.insert(enrollment).values(
        active.map((r) => ({
          studentId: studentId.get(r.schoolNumber)!,
          academicYearId: year.id,
          classroomId: classId.get(r.classCode)!,
        })),
      );
    }

    await tx
      .update(importBatch)
      .set({ status: "APPLIED", appliedAt: new Date() })
      .where(eq(importBatch.id, batchId));
    const summary = { students: studentRows.length, enrolled: active.length, classes: classRows.length };
    await writeAudit(tx, {
      actorUserId: actor.id,
      action: "student.import",
      entityType: "import_batch",
      entityId: batchId,
      after: { year: year.name, file: batch.fileName, ...summary },
    });
    return summary;
  });
}

export async function discardImportBatch(db: Db, actor: Actor, batchId: string) {
  authorize(actor, { type: "student.import" });
  await loadPendingBatch(db, batchId);
  await db.update(importBatch).set({ status: "DISCARDED" }).where(eq(importBatch.id, batchId));
}
