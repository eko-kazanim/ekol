import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageShell } from "@/components/page-shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireUser, type CurrentUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { can } from "@/lib/policy";
import { cn } from "@/lib/utils";
import { findReport, parseFilters, runReport } from "@/modules/reports";
import { AUDIT_ACTION_GROUPS } from "@/modules/reports/activity";
import { CATEGORY_LABELS, STATUS_LABELS } from "@/modules/reports/sql";
import type { ReportDef, ReportFilters, Section } from "@/modules/reports/types";
import { listClassrooms, listStudents } from "@/modules/school/students";
import { getOpenYear, listYears } from "@/modules/school/years";

type Props = PageProps<"/reports/[key]">;

export default function ReportPage({ params, searchParams }: Props) {
  return (
    <Suspense fallback={<p className="p-6">Yükleniyor…</p>}>
      <ReportContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;
const selectClass = "h-11 rounded-lg border border-input bg-transparent px-2.5 text-sm sm:h-8";

async function ReportContent({ params, searchParams }: Props) {
  const me = await requireUser();
  const def = findReport((await params).key);
  if (!def || !can(me, { type: "report.view" }) || (def.adminOnly && !can(me, { type: "report.audit" }))) notFound();

  const raw = Object.fromEntries(Object.entries(await searchParams).map(([k, v]) => [k, one(v)]));
  const open = await getOpenYear(db);
  const { filters, missing } = parseFilters(def, raw, open?.id ?? null);
  const result = missing ? null : await runReport(db, me, def, filters);
  // The export link repeats exactly the filters the report ran with.
  const query = new URLSearchParams(
    Object.entries({
      year: def.filters.includes("year") ? filters.yearId : undefined,
      from: filters.from,
      to: filters.to,
      classroom: filters.classroomId,
      category: filters.category,
      status: filters.status,
      student: filters.studentId,
      action: filters.action,
    }).filter((e): e is [string, string] => !!e[1]),
  ).toString();

  return (
    <PageShell
      title={def.title}
      actions={
        result && (
          <div className="flex gap-2">
            <Button variant="outline" nativeButton={false} render={<a href={`/reports/${def.key}/export?format=pdf&${query}`} target="_blank" rel="noopener" />}>
              PDF
            </Button>
            <Button variant="outline" nativeButton={false} render={<a href={`/reports/${def.key}/export?format=xlsx&${query}`} />}>
              Excel
            </Button>
          </div>
        )
      }
    >
      <Link href="/reports" className="-mt-4 text-sm text-muted-foreground underline print:hidden">
        ← Raporlar
      </Link>
      <Filters me={me} def={def} filters={filters} q={raw.q} />
      {missing ? (
        <p className="text-muted-foreground">
          {def.requires === "student"
            ? "Raporu görmek için öğrenci seçin."
            : def.requires === "classroom"
              ? "Raporu görmek için sınıf seçin."
              : "Açık eğitim yılı yok."}
        </p>
      ) : (
        result && (
          <>
            <p className="text-sm text-muted-foreground">{result.scope}</p>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {result.summary.map((t) => (
                <div key={t.label} className="rounded-xl border p-3">
                  <div className="text-xs text-muted-foreground">{t.label}</div>
                  <div className="text-lg font-semibold tabular-nums">{t.value}</div>
                </div>
              ))}
            </div>
            {result.sections.map((s) => (
              <SectionTable key={s.title} section={s} />
            ))}
          </>
        )
      )}
    </PageShell>
  );
}

async function Filters({ me, def, filters, q }: { me: CurrentUser; def: ReportDef; filters: ReportFilters; q?: string }) {
  const has = (k: ReportDef["filters"][number]) => def.filters.includes(k);
  const years = has("year") ? await listYears(db) : [];
  const yearForLists = filters.yearId === "all" ? years.find((y) => y.status === "OPEN")?.id ?? years[0]?.id : filters.yearId;
  const [classes, students] = await Promise.all([
    has("classroom") && yearForLists ? listClassrooms(db, me, yearForLists) : [],
    has("student") && yearForLists && q ? listStudents(db, me, { yearId: yearForLists, q }) : [],
  ]);

  return (
    <Card className="print:hidden">
      <CardContent className="flex flex-col gap-3">
        <form className="flex flex-wrap items-end gap-2">
          {has("student") && filters.studentId && <input type="hidden" name="student" value={filters.studentId} />}
          {has("year") && (
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              Eğitim yılı
              <select name="year" defaultValue={filters.yearId} className={selectClass}>
                {def.key === "student" && <option value="all">Tüm yıllar (karne)</option>}
                {years.map((y) => (
                  <option key={y.id} value={y.id}>
                    {y.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {has("dateRange") && (
            <>
              <label className="flex flex-col gap-1 text-xs text-muted-foreground">
                Başlangıç
                <Input type="date" name="from" defaultValue={filters.from} className="w-40" />
              </label>
              <label className="flex flex-col gap-1 text-xs text-muted-foreground">
                Bitiş
                <Input type="date" name="to" defaultValue={filters.to} className="w-40" />
              </label>
            </>
          )}
          {has("classroom") && (
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              Sınıf
              <select name="classroom" defaultValue={filters.classroomId ?? ""} className={selectClass}>
                <option value="">{def.requires === "classroom" ? "Sınıf seçin" : "Tüm sınıflar"}</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code}
                  </option>
                ))}
              </select>
            </label>
          )}
          {has("category") && (
            <Choice name="category" label="Kategori" value={filters.category} options={CATEGORY_LABELS} all="Tüm kategoriler" />
          )}
          {has("status") && <Choice name="status" label="Durum" value={filters.status} options={STATUS_LABELS} all="Tüm durumlar" />}
          {has("action") && (
            <Choice name="action" label="İşlem türü" value={filters.action} options={AUDIT_ACTION_GROUPS} all="Tüm işlemler" />
          )}
          <Button type="submit">Göster</Button>
        </form>

        {has("student") && (
          <form className="flex flex-col gap-2 border-t pt-3">
            {has("year") && <input type="hidden" name="year" value={filters.yearId} />}
            {filters.from && <input type="hidden" name="from" value={filters.from} />}
            {filters.to && <input type="hidden" name="to" value={filters.to} />}
            <div className="flex gap-2">
              <Input name="q" defaultValue={q} placeholder="Öğrenci ara: ad, soyad veya okul no" className="max-w-sm" />
              <Button type="submit" variant="outline">
                Ara
              </Button>
            </div>
            {q && students.length === 0 && <p className="text-sm text-muted-foreground">Eşleşen öğrenci yok.</p>}
            {students.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {students.slice(0, 30).map((s) => (
                  <Link
                    key={s.id}
                    href={`?${new URLSearchParams({ year: filters.yearId, ...(filters.from && { from: filters.from }), ...(filters.to && { to: filters.to }), student: s.id })}`}
                    className={cn("rounded-md border px-2.5 py-1 text-sm hover:bg-muted", s.id === filters.studentId && "bg-muted font-medium")}
                  >
                    {s.firstName} {s.lastName} · {s.schoolNumber} · {s.classCode}
                  </Link>
                ))}
              </div>
            )}
          </form>
        )}
      </CardContent>
    </Card>
  );
}

function Choice({ name, label, value, options, all }: { name: string; label: string; value?: string; options: Record<string, string>; all: string }) {
  return (
    <label className="flex flex-col gap-1 text-xs text-muted-foreground">
      {label}
      <select name={name} defaultValue={value ?? ""} className={selectClass}>
        <option value="">{all}</option>
        {Object.entries(options).map(([k, v]) => (
          <option key={k} value={k}>
            {v}
          </option>
        ))}
      </select>
    </label>
  );
}

function SectionTable({ section }: { section: Section }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{section.title}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {section.rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">Kayıt yok.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                {section.columns.map((c) => (
                  <TableHead key={c.key} className={cn(c.numeric && "text-right")}>
                    {c.label}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {section.rows.map((row, i) => (
                <TableRow key={i}>
                  {section.columns.map((c) => {
                    const v = row[c.key];
                    return (
                      <TableCell key={c.key} className={cn(c.numeric && "text-right tabular-nums", "whitespace-normal")}>
                        {v === null || v === undefined || v === ""
                          ? "—"
                          : typeof v === "number"
                            ? v.toLocaleString("tr-TR", { maximumFractionDigits: 2 })
                            : v}
                      </TableCell>
                    );
                  })}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        {section.note && <p className="text-xs text-muted-foreground">{section.note}</p>}
      </CardContent>
    </Card>
  );
}
