import ExcelJS from "exceljs";
import { and, asc, desc, eq, ilike, or, sql } from "drizzle-orm";
import { writeAudit } from "@/lib/audit";
import type { Db } from "@/lib/db";
import { DomainError } from "@/lib/errors";
import { authorize, type Actor } from "@/lib/policy";
import { foldTurkish } from "@/lib/search";
import { getSchool } from "@/modules/school/years";
import {
  catalogVersion,
  environmentalReference,
  productTypePointRange,
  type ProductCategory,
} from "./schema";

// FA Ek B.2 columns. Category-specific columns become `attributes`.
const ATTRIBUTE_COLUMNS: Record<ProductCategory, string[]> = {
  book: ["title", "author", "publisher", "isbn"],
  toy: ["material", "size_group", "electronic"],
  clothing: ["clothing_type", "size", "material"],
};
const ECO_COLUMNS = ["co2_kg", "water_liter", "energy_kwh", "waste_kg"] as const;
const REQUIRED = ["reference_code", "category", "reference_name", ...ECO_COLUMNS];
export const CATALOG_COLUMNS = [
  "reference_code",
  "category",
  "reference_name",
  ...new Set(Object.values(ATTRIBUTE_COLUMNS).flat()),
  ...ECO_COLUMNS,
];

const CATEGORY_ALIASES: Record<string, ProductCategory> = {
  book: "book", kitap: "book",
  toy: "toy", oyuncak: "toy",
  clothing: "clothing", kıyafet: "clothing", kiyafet: "clothing",
};

export const CATEGORY_LABELS: Record<ProductCategory, string> = { book: "Kitap", toy: "Oyuncak", clothing: "Kıyafet" };

// A fallback type per category so intake never stalls on an unlisted item (pending manager decision).
// Eco values start at zero; staff can edit them for that one item (FR-EC-04).
export const OTHER_CODE: Record<ProductCategory, string> = {
  book: "DIGER-KITAP",
  toy: "DIGER-OYUNCAK",
  clothing: "DIGER-KIYAFET",
};

export type CatalogRow = {
  referenceCode: string;
  category: ProductCategory;
  name: string;
  attributes: Record<string, string>;
  isbn: string | null;
  co2Kg: string;
  waterLiter: string;
  energyKwh: string;
  wasteKg: string;
};
export type CatalogError = { line: number; message: string };

const clean = (v: string) => v.replace(/\s+/g, " ").trim();
export const normalizeIsbn = (v: string) => v.toUpperCase().replace(/[^0-9X]/g, "");

function parseAmount(text: string): string | null {
  const v = text.replace(",", ".");
  return /^\d+(\.\d+)?$/.test(v) ? v : null;
}

export async function parseCatalogWorkbook(data: ArrayBuffer): Promise<{ rows: CatalogRow[]; errors: CatalogError[] }> {
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(data);
  } catch {
    return { rows: [], errors: [{ line: 0, message: "Dosya okunamadı. .xlsx biçimini kullanın." }] };
  }
  const sheet = workbook.worksheets[0];
  if (!sheet) return { rows: [], errors: [{ line: 0, message: "Dosyada sayfa yok." }] };

  const header = new Map<string, number>();
  sheet.getRow(1).eachCell((cell, col) => header.set(clean(cell.text).toLowerCase(), col));
  const missing = REQUIRED.filter((c) => !header.has(c));
  if (missing.length) return { rows: [], errors: [{ line: 1, message: `Eksik sütun: ${missing.join(", ")}` }] };

  const rows: CatalogRow[] = [];
  const errors: CatalogError[] = [];
  const seen = new Map<string, number>();

  sheet.eachRow((row, line) => {
    if (line === 1) return;
    const get = (col: string) => (header.has(col) ? clean(row.getCell(header.get(col)!).text) : "");
    if (CATALOG_COLUMNS.every((c) => get(c) === "")) return;

    const empty = REQUIRED.filter((c) => get(c) === "");
    if (empty.length) return void errors.push({ line, message: `Boş zorunlu alan: ${empty.join(", ")}` });

    const category = CATEGORY_ALIASES[get("category").toLocaleLowerCase("tr")];
    if (!category) return void errors.push({ line, message: `Bilinmeyen kategori: ${get("category")}` });

    const amounts = ECO_COLUMNS.map((c) => parseAmount(get(c)));
    const bad = ECO_COLUMNS.filter((_, i) => amounts[i] === null);
    if (bad.length) return void errors.push({ line, message: `Sayı olmalı (0 veya pozitif): ${bad.join(", ")}` });

    const code = get("reference_code").toUpperCase();
    if (seen.has(code)) return void errors.push({ line, message: `Referans kodu ${code} ${seen.get(code)}. satırda da var.` });
    seen.set(code, line);

    const attributes = Object.fromEntries(
      ATTRIBUTE_COLUMNS[category].map((c) => [c, get(c)]).filter(([, v]) => v !== ""),
    );
    const isbn = category === "book" && attributes.isbn ? normalizeIsbn(attributes.isbn) : null;
    rows.push({
      referenceCode: code,
      category,
      name: get("reference_name"),
      attributes,
      isbn,
      co2Kg: amounts[0]!,
      waterLiter: amounts[1]!,
      energyKwh: amounts[2]!,
      wasteKg: amounts[3]!,
    });
  });

  if (rows.length === 0 && errors.length === 0) errors.push({ line: 0, message: "Dosyada referans satırı yok." });
  return { rows, errors };
}

function withOtherRows(rows: CatalogRow[]): CatalogRow[] {
  const codes = new Set(rows.map((r) => r.referenceCode));
  const extra = (Object.keys(OTHER_CODE) as ProductCategory[])
    .filter((c) => !codes.has(OTHER_CODE[c]))
    .map((c) => ({
      referenceCode: OTHER_CODE[c],
      category: c,
      name: `Diğer ${CATEGORY_LABELS[c].toLocaleLowerCase("tr")}`,
      attributes: {},
      isbn: null,
      co2Kg: "0",
      waterLiter: "0",
      energyKwh: "0",
      wasteKg: "0",
    }));
  return [...rows, ...extra];
}

/** AC-03: a file with errors is not stored at all, so the active catalog cannot change. */
export async function createCatalogDraft(
  db: Db,
  actor: Actor,
  fileName: string,
  data: ArrayBuffer,
): Promise<{ versionId?: string; errors?: CatalogError[] }> {
  authorize(actor, { type: "catalog.manage" });
  const { rows, errors } = await parseCatalogWorkbook(data);
  if (errors.length) return { errors };

  const s = await getSchool(db);
  return db.transaction(async (tx) => {
    const [version] = await tx
      .insert(catalogVersion)
      .values({ schoolId: s.id, fileName, uploadedBy: actor.id })
      .returning({ id: catalogVersion.id });
    await tx
      .insert(environmentalReference)
      .values(withOtherRows(rows).map((r) => ({ ...r, catalogVersionId: version.id })));
    return { versionId: version.id };
  });
}

export async function getActiveCatalog(db: Db) {
  const s = await getSchool(db);
  const [row] = await db
    .select()
    .from(catalogVersion)
    .where(and(eq(catalogVersion.schoolId, s.id), eq(catalogVersion.status, "ACTIVE")));
  return row ?? null;
}

export async function listCatalogVersions(db: Db, actor: Actor) {
  authorize(actor, { type: "catalog.manage" });
  const s = await getSchool(db);
  return db
    .select({
      id: catalogVersion.id,
      fileName: catalogVersion.fileName,
      status: catalogVersion.status,
      createdAt: catalogVersion.createdAt,
      activatedAt: catalogVersion.activatedAt,
      references: sql<number>`(select count(*)::int from ${environmentalReference} where ${environmentalReference.catalogVersionId} = ${catalogVersion.id})`,
    })
    .from(catalogVersion)
    .where(eq(catalogVersion.schoolId, s.id))
    .orderBy(desc(catalogVersion.createdAt));
}

export async function listReferences(db: Db, actor: Actor, versionId: string) {
  authorize(actor, { type: "catalog.manage" });
  return db
    .select()
    .from(environmentalReference)
    .where(eq(environmentalReference.catalogVersionId, versionId))
    .orderBy(asc(environmentalReference.category), asc(environmentalReference.name));
}

// FR-EC-02: the new version replaces the active one; item snapshots stay as they were.
export async function activateCatalog(db: Db, actor: Actor, versionId: string) {
  authorize(actor, { type: "catalog.manage" });
  await db.transaction(async (tx) => {
    const [draft] = await tx
      .select()
      .from(catalogVersion)
      .where(and(eq(catalogVersion.id, versionId), eq(catalogVersion.status, "DRAFT")))
      .for("update");
    if (!draft) throw new DomainError("Aktifleştirilecek taslak bulunamadı.");
    await tx
      .update(catalogVersion)
      .set({ status: "ARCHIVED" })
      .where(and(eq(catalogVersion.schoolId, draft.schoolId), eq(catalogVersion.status, "ACTIVE")));
    await tx
      .update(catalogVersion)
      .set({ status: "ACTIVE", activatedAt: new Date() })
      .where(eq(catalogVersion.id, versionId));
    await writeAudit(tx, {
      actorUserId: actor.id,
      action: "catalog.activate",
      entityType: "catalog_version",
      entityId: versionId,
      after: { fileName: draft.fileName },
    });
  });
}

export type PointRangeInput = { bringMin: number; bringMax: number; takeMin: number; takeMax: number };

export async function listPointRanges(db: Db, actor: Actor) {
  authorize(actor, { type: "catalog.manage" });
  const active = await getActiveCatalog(db);
  if (!active) return null;
  return db
    .select({
      referenceCode: environmentalReference.referenceCode,
      name: environmentalReference.name,
      category: environmentalReference.category,
      bringMin: productTypePointRange.bringMin,
      bringMax: productTypePointRange.bringMax,
      takeMin: productTypePointRange.takeMin,
      takeMax: productTypePointRange.takeMax,
    })
    .from(environmentalReference)
    .leftJoin(
      productTypePointRange,
      and(
        eq(productTypePointRange.schoolId, active.schoolId),
        eq(productTypePointRange.referenceCode, environmentalReference.referenceCode),
      ),
    )
    .where(eq(environmentalReference.catalogVersionId, active.id))
    .orderBy(asc(environmentalReference.category), asc(environmentalReference.name));
}

// FR-PT-03/05: changing a range affects only later intakes; items keep their snapshot.
export async function setPointRange(db: Db, actor: Actor, referenceCode: string, range: PointRangeInput) {
  authorize(actor, { type: "catalog.manage" });
  const values = [range.bringMin, range.bringMax, range.takeMin, range.takeMax];
  if (values.some((v) => !Number.isInteger(v) || v < 0)) throw new DomainError("Puanlar 0 veya pozitif tam sayı olmalı.");
  if (range.bringMin > range.bringMax || range.takeMin > range.takeMax) {
    throw new DomainError("Alt sınır üst sınırdan büyük olamaz.");
  }
  const s = await getSchool(db);
  const [before] = await db
    .select()
    .from(productTypePointRange)
    .where(and(eq(productTypePointRange.schoolId, s.id), eq(productTypePointRange.referenceCode, referenceCode)));
  await db
    .insert(productTypePointRange)
    .values({ schoolId: s.id, referenceCode, ...range, updatedBy: actor.id })
    .onConflictDoUpdate({
      target: [productTypePointRange.schoolId, productTypePointRange.referenceCode],
      set: { ...range, updatedBy: actor.id, updatedAt: new Date() },
    });
  await writeAudit(db, {
    actorUserId: actor.id,
    action: "point_range.set",
    entityType: "product_type_point_range",
    entityId: referenceCode,
    before: before ? { bringMin: before.bringMin, bringMax: before.bringMax, takeMin: before.takeMin, takeMax: before.takeMax } : null,
    after: range,
  });
}

const MATCH_LIMIT = 5;

/** FR-EC-03: ISBN exact match first, then the closest names in the category; "Diğer" is always offered. */
export async function matchReferences(db: Db, actor: Actor, category: ProductCategory, query: string) {
  authorize(actor, { type: "item.work" });
  const active = await getActiveCatalog(db);
  if (!active) throw new DomainError("Aktif çevresel katalog yok. Yönetimden katalog yükleyin.");

  const columns = {
    id: environmentalReference.id,
    referenceCode: environmentalReference.referenceCode,
    name: environmentalReference.name,
    co2Kg: environmentalReference.co2Kg,
    waterLiter: environmentalReference.waterLiter,
    energyKwh: environmentalReference.energyKwh,
    wasteKg: environmentalReference.wasteKg,
    bringMin: productTypePointRange.bringMin,
    bringMax: productTypePointRange.bringMax,
    takeMin: productTypePointRange.takeMin,
    takeMax: productTypePointRange.takeMax,
  };
  const base = () =>
    db
      .select(columns)
      .from(environmentalReference)
      .leftJoin(
        productTypePointRange,
        and(
          eq(productTypePointRange.schoolId, active.schoolId),
          eq(productTypePointRange.referenceCode, environmentalReference.referenceCode),
        ),
      );
  const inCategory = and(
    eq(environmentalReference.catalogVersionId, active.id),
    eq(environmentalReference.category, category),
  );

  const q = foldTurkish(query.trim());
  const isbn = normalizeIsbn(query);
  const byIsbn =
    category === "book" && (isbn.length === 10 || isbn.length === 13)
      ? await base().where(and(inCategory, eq(environmentalReference.isbn, isbn)))
      : [];

  const byName = q
    ? await base()
        .where(
          and(
            inCategory,
            or(sql`${environmentalReference.searchName} % ${q}`, ilike(environmentalReference.searchName, `%${q}%`)),
          ),
        )
        .orderBy(sql`similarity(${environmentalReference.searchName}, ${q}) desc`)
        .limit(MATCH_LIMIT)
    : [];

  const other = await base().where(and(inCategory, eq(environmentalReference.referenceCode, OTHER_CODE[category])));

  const seen = new Set<string>();
  return [...byIsbn, ...byName, ...other].filter((r) => !seen.has(r.id) && seen.add(r.id));
}
