import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageShell } from "@/components/page-shell";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { can } from "@/lib/policy";
import { CATEGORY_LABELS } from "@/modules/catalog/service";
import { listQuotaExceptions } from "@/modules/items/delivery";
import { GrantForm } from "./grant-form";

const dateFormat = new Intl.DateTimeFormat("tr-TR", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Istanbul" });

export default function QuotaExceptionsPage() {
  return (
    <PageShell title="Kota istisnaları">
      <Suspense fallback={<p>Yükleniyor…</p>}>
        <ExceptionsContent />
      </Suspense>
    </PageShell>
  );
}

async function ExceptionsContent() {
  const me = await requireUser();
  if (!can(me, { type: "quota.exception" })) notFound();
  const rows = await listQuotaExceptions(db, me);

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Yeni istisna</CardTitle>
          <CardDescription>
            Haftalık alma sınırı dolmuş bir öğrenciye, seçilen kategoride bir ürün daha alma hakkı verir. Tek
            kullanımlıktır ve teslimde otomatik kullanılır.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <GrantForm />
        </CardContent>
      </Card>
      <Card>
        <CardContent>
          {rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">Henüz istisna yok.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Öğrenci</TableHead>
                  <TableHead>Kategori</TableHead>
                  <TableHead>Gerekçe</TableHead>
                  <TableHead>Verildi</TableHead>
                  <TableHead>Durum</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell>
                      {r.firstName} {r.lastName} <span className="text-muted-foreground">({r.schoolNumber})</span>
                    </TableCell>
                    <TableCell>{CATEGORY_LABELS[r.category]}</TableCell>
                    <TableCell>{r.reason}</TableCell>
                    <TableCell className="text-xs">{dateFormat.format(r.createdAt)}</TableCell>
                    <TableCell>
                      <Badge variant={r.usedAt ? "outline" : "secondary"}>{r.usedAt ? "Kullanıldı" : "Bekliyor"}</Badge>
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
