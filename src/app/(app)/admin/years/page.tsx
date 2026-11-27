import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageShell } from "@/components/page-shell";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { can } from "@/lib/policy";
import { defaultYear, listYears } from "@/modules/school/years";
import { YearForm } from "./year-form";

export default function YearsPage() {
  return (
    <PageShell title="Eğitim yılları">
      <Suspense fallback={<p>Yükleniyor…</p>}>
        <YearsContent />
      </Suspense>
    </PageShell>
  );
}

const dateFormat = new Intl.DateTimeFormat("tr-TR", { dateStyle: "long", timeZone: "UTC" });

async function YearsContent() {
  const me = await requireUser();
  if (!can(me, { type: "year.manage" })) notFound();
  const years = await listYears(db);
  const hasOpen = years.some((y) => y.status === "OPEN");

  return (
    <>
      {!hasOpen && (
        <Card>
          <CardHeader>
            <CardTitle>Yeni eğitim yılı</CardTitle>
          </CardHeader>
          <CardContent>
            <YearForm defaults={defaultYear()} />
          </CardContent>
        </Card>
      )}
      <Card>
        <CardContent>
          {years.length === 0 ? (
            <p className="text-sm text-muted-foreground">Henüz eğitim yılı yok.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Yıl</TableHead>
                  <TableHead>Başlangıç</TableHead>
                  <TableHead>Bitiş</TableHead>
                  <TableHead>Durum</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {years.map((y) => (
                  <TableRow key={y.id}>
                    <TableCell className="font-medium">{y.name}</TableCell>
                    <TableCell>{dateFormat.format(new Date(y.startsOn))}</TableCell>
                    <TableCell>{dateFormat.format(new Date(y.endsOn))}</TableCell>
                    <TableCell>
                      <Badge variant={y.status === "OPEN" ? "secondary" : "outline"}>
                        {y.status === "OPEN" ? "Açık" : "Kapalı"}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </>
  );
}
