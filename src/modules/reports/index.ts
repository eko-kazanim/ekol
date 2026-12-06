import { z } from "zod";
import { writeAudit } from "@/lib/audit";
import type { Db } from "@/lib/db";
import { authorize, type Actor } from "@/lib/policy";
import { AUDIT_ACTION_GROUPS, auditReport, bonusReport, goalsReport } from "./activity";
import { buildReportWorkbook } from "./excel";
import { classReport, studentReport } from "./people";
import { renderReportPdf } from "./pdf";
import { inventoryReport, schoolReport } from "./school";
import type { ReportDef, ReportFilters, ReportResult } from "./types";

export const REPORTS: ReportDef[] = [studentReport, classReport, schoolReport, inventoryReport, bonusReport, goalsReport, auditReport];

export const findReport = (key: string) => REPORTS.find((r) => r.key === key);

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const schema = z.object({
  year: z.union([z.uuid(), z.literal("all")]).optional(),
  from: day.optional(),
  to: day.optional(),
  classroom: z.uuid().optional(),
  category: z.enum(["book", "toy", "clothing"]).optional(),
  status: z.enum(["IN_CENTER", "DELIVERED", "DROPPED"]).optional(),
  student: z.uuid().optional(),
  action: z.enum(Object.keys(AUDIT_ACTION_GROUPS) as [string, ...string[]]).optional(),
});

/**
 * Reads the filters a report accepts from URL parameters. Invalid or foreign values are dropped,
 * never rejected: a bad link shows the report with defaults. The year defaults to the open year;
 * "all" is accepted only by the student report (the cumulative report card).
 */
export function parseFilters(def: ReportDef, params: Record<string, string | undefined>, openYearId: string | null) {
  const value = <K extends keyof z.infer<typeof schema>>(key: K) => {
    const parsed = schema.shape[key].safeParse(params[key] || undefined);
    return parsed.success ? (parsed.data as z.infer<typeof schema>[K]) : undefined;
  };
  const has = (k: ReportDef["filters"][number]) => def.filters.includes(k);

  let year = has("year") ? value("year") : undefined;
  if (year === "all" && def.key !== "student") year = undefined;
  const filters: ReportFilters = {
    yearId: year ?? openYearId ?? "all",
    from: has("dateRange") ? value("from") : undefined,
    to: has("dateRange") ? value("to") : undefined,
    classroomId: has("classroom") ? value("classroom") : undefined,
    category: has("category") ? value("category") : undefined,
    status: has("status") ? value("status") : undefined,
    studentId: has("student") ? value("student") : undefined,
    action: has("action") ? value("action") : undefined,
  };
  const missing =
    (def.requires === "student" && !filters.studentId) ||
    (def.requires === "classroom" && !filters.classroomId) ||
    // Year-scoped reports cannot run before the first year is opened.
    (filters.yearId === "all" && def.key !== "student" && has("year"));
  return { filters, missing };
}

export function canSeeReport(actor: Actor, def: ReportDef) {
  authorize(actor, { type: "report.view" });
  if (def.adminOnly) authorize(actor, { type: "report.audit" });
}

export async function runReport(db: Db, actor: Actor, def: ReportDef, filters: ReportFilters): Promise<ReportResult> {
  canSeeReport(actor, def);
  return def.compute(db, filters);
}

export type ExportFormat = "pdf" | "xlsx";

// Every download is recorded: exports leave the system with personal data in them (FA §9.4).
export async function exportReport(db: Db, actor: Actor, def: ReportDef, filters: ReportFilters, format: ExportFormat) {
  const result = await runReport(db, actor, def, filters);
  const file = format === "pdf" ? await renderReportPdf(result) : await buildReportWorkbook(result);
  await writeAudit(db, {
    actorUserId: actor.id,
    action: "report.export",
    entityType: "report",
    entityId: def.key,
    after: { format, filters },
  });
  return file;
}
