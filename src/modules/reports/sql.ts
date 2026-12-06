import { sql, type SQL } from "drizzle-orm";
import { dayAfter, dayStart } from "@/lib/time";
import type { ReportFilters } from "./types";

// Shared WHERE fragments. Column names are fixed strings from report code, never user input.

export const yearCond = (column: string, f: ReportFilters): SQL =>
  f.yearId === "all" ? sql`TRUE` : sql`${sql.raw(column)} = ${f.yearId}`;

export const dateCond = (column: string, f: ReportFilters): SQL =>
  sql.join(
    [
      sql`TRUE`,
      ...(f.from ? [sql`${sql.raw(column)} >= ${dayStart(f.from)}`] : []),
      ...(f.to ? [sql`${sql.raw(column)} < ${dayAfter(f.to)}`] : []),
    ],
    sql` AND `,
  );

export const POINT_KIND_LABELS: Record<string, string> = {
  BRING: "Getirme",
  TAKE: "Alma",
  BONUS: "Bonus",
  CORRECTION: "Düzeltme",
};

export const CATEGORY_LABELS: Record<string, string> = { book: "Kitap", toy: "Oyuncak", clothing: "Kıyafet" };

export const STATUS_LABELS: Record<string, string> = {
  IN_CENTER: "Merkezde",
  DELIVERED: "Öğrenciye verildi",
  DROPPED: "Merkezden çıkarıldı",
};
