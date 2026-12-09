import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageShell } from "@/components/page-shell";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { can } from "@/lib/policy";
import { REPORTS } from "@/modules/reports";
import { getOpenYear, listYears } from "@/modules/school/years";

export default function ReportsPage() {
  return (
    <PageShell title="Raporlar">
      <Suspense fallback={<p>Yükleniyor…</p>}>
        <ReportsContent />
      </Suspense>
    </PageShell>
  );
}

async function ReportsContent() {
  const me = await requireUser();
  if (!can(me, { type: "report.view" })) notFound();
  const reports = REPORTS.filter((r) => !r.adminOnly || can(me, { type: "report.audit" }));
  const exporter = can(me, { type: "data.export" });
  const [years, open] = exporter ? await Promise.all([listYears(db), getOpenYear(db)]) : [[], null];

  return (
    <>
      <div data-tour="reports-list" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {reports.map((r) => (
          <Link key={r.key} href={`/reports/${r.key}`} className="rounded-xl focus-visible:ring-2 focus-visible:ring-ring">
            <Card className="h-full transition-colors hover:bg-muted/50">
              <CardHeader>
                <CardTitle>{r.title}</CardTitle>
                <CardDescription>{r.description}</CardDescription>
              </CardHeader>
            </Card>
          </Link>
        ))}
      </div>
      {exporter && years.length > 0 && (
        <Card data-tour="reports-export">
          <CardHeader>
            <CardTitle>Ham veri dışa aktarma</CardTitle>
            <CardDescription>
              Seçilen yılın öğrenci, ürün, hareket, puan, eko ve bonus kayıtları; her tablo ayrı sayfada (Excel). İndirme
              denetim kaydına yazılır.
            </CardDescription>
            <form action="/reports/data-export" className="mt-2 flex flex-wrap gap-2">
              <select
                name="year"
                defaultValue={open?.id ?? years[0].id}
                aria-label="Eğitim yılı"
                className="h-11 rounded-lg border border-input bg-transparent px-2.5 text-sm sm:h-8"
              >
                {years.map((y) => (
                  <option key={y.id} value={y.id}>
                    {y.name}
                  </option>
                ))}
              </select>
              <Button type="submit" variant="outline">
                Excel indir
              </Button>
            </form>
          </CardHeader>
        </Card>
      )}
    </>
  );
}
