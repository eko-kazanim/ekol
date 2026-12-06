import type { Db } from "@/lib/db";

// One report definition feeds three outputs: the screen table, Excel and PDF (FA §8.1).

export type FilterKey = "year" | "dateRange" | "classroom" | "category" | "status" | "student" | "action";

export type ReportFilters = {
  // An academic year id, or "all" (only the student report accepts it: the cumulative report card).
  yearId: string;
  from?: string;
  to?: string;
  classroomId?: string;
  category?: "book" | "toy" | "clothing";
  status?: "IN_CENTER" | "DELIVERED" | "DROPPED";
  studentId?: string;
  action?: string;
};

export type Cell = string | number | null;
export type Column = { key: string; label: string; numeric?: boolean };
export type Section = { title: string; columns: Column[]; rows: Record<string, Cell>[]; note?: string };

export type ReportResult = {
  title: string;
  // Human-readable filter description, printed on exports.
  scope: string;
  summary: { label: string; value: string }[];
  sections: Section[];
};

export type ReportDef = {
  key: string;
  title: string;
  description: string;
  filters: FilterKey[];
  // A filter the report cannot run without (e.g. the student report needs a student).
  requires?: FilterKey;
  // Only school and system admins (the audit report).
  adminOnly?: boolean;
  compute: (db: Db, filters: ReportFilters) => Promise<ReportResult>;
};

export const num = (v: number | string | null | undefined, digits = 2) =>
  Number(v ?? 0).toLocaleString("tr-TR", { maximumFractionDigits: digits });
