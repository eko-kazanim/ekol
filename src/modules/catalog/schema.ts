import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { user } from "../../lib/auth/schema";
import { school } from "../school/schema";

// Fixed main categories (FR-PR-01); a new one needs a code change.
export const productCategory = pgEnum("product_category", ["book", "toy", "clothing"]);
export type ProductCategory = (typeof productCategory.enumValues)[number];

const id = () => uuid().primaryKey().default(sql`uuidv7()`);
const tz = { withTimezone: true } as const;
export const ecoNumeric = () => numeric({ precision: 12, scale: 3 });

export const catalogVersionStatus = pgEnum("catalog_version_status", ["DRAFT", "ACTIVE", "ARCHIVED"]);

// An upload is stored as a DRAFT version and becomes ACTIVE only when confirmed (FR-EC-01/02).
export const catalogVersion = pgTable(
  "catalog_version",
  {
    id: id(),
    schoolId: uuid()
      .notNull()
      .references(() => school.id),
    fileName: text().notNull(),
    status: catalogVersionStatus().notNull().default("DRAFT"),
    uploadedBy: text()
      .notNull()
      .references(() => user.id),
    createdAt: timestamp(tz).notNull().defaultNow(),
    activatedAt: timestamp(tz),
  },
  (t) => [
    uniqueIndex("catalog_version_one_active_per_school")
      .on(t.schoolId)
      .where(sql`${t.status} = 'ACTIVE'`),
  ],
);

export const environmentalReference = pgTable(
  "environmental_reference",
  {
    id: id(),
    catalogVersionId: uuid()
      .notNull()
      .references(() => catalogVersion.id),
    referenceCode: text().notNull(),
    category: productCategory().notNull(),
    name: text().notNull(),
    attributes: jsonb().$type<Record<string, string>>().notNull(),
    isbn: text(),
    co2Kg: ecoNumeric().notNull(),
    waterLiter: ecoNumeric().notNull(),
    energyKwh: ecoNumeric().notNull(),
    wasteKg: ecoNumeric().notNull(),
    searchName: text()
      .notNull()
      .generatedAlwaysAs(sql`lower(translate(name, 'ÇĞİIÖŞÜçğıöşü', 'CGIIOSUcgiosu'))`),
  },
  (t) => [
    unique().on(t.catalogVersionId, t.referenceCode),
    index().on(t.catalogVersionId, t.isbn),
    index().using("gin", t.searchName.op("gin_trgm_ops")),
  ],
);

// Point ranges per product type, set by hand (manager decision). Keyed by reference code,
// so they survive catalog re-uploads.
export const productTypePointRange = pgTable(
  "product_type_point_range",
  {
    schoolId: uuid()
      .notNull()
      .references(() => school.id),
    referenceCode: text().notNull(),
    bringMin: integer().notNull(),
    bringMax: integer().notNull(),
    takeMin: integer().notNull(),
    takeMax: integer().notNull(),
    updatedBy: text()
      .notNull()
      .references(() => user.id),
    updatedAt: timestamp(tz).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.schoolId, t.referenceCode] }),
    check("point_range_valid", sql`0 <= ${t.bringMin} AND ${t.bringMin} <= ${t.bringMax} AND 0 <= ${t.takeMin} AND ${t.takeMin} <= ${t.takeMax}`),
  ],
);

export const categorySetting = pgTable(
  "category_setting",
  {
    schoolId: uuid()
      .notNull()
      .references(() => school.id),
    category: productCategory().notNull(),
    weeklyBringQuota: integer().notNull(),
    weeklyTakeQuota: integer().notNull(),
  },
  (t) => [primaryKey({ columns: [t.schoolId, t.category] })],
);
