import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageShell } from "@/components/page-shell";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { can } from "@/lib/policy";
import { CATEGORY_LABELS, listPointRanges } from "@/modules/catalog/service";
import { RangeRow } from "./range-row";

export default function PointRangesPage() {
  return (
    <PageShell title="Puan aralıkları">
      <Suspense fallback={<p>Yükleniyor…</p>}>
        <RangesContent />
      </Suspense>
    </PageShell>
  );
}

async function RangesContent() {
  const me = await requireUser();
  if (!can(me, { type: "catalog.manage" })) notFound();
  const rows = await listPointRanges(db, me);
  if (!rows) {
    return (
      <p className="text-muted-foreground">
        Aktif katalog yok.{" "}
        <Link href="/admin/catalog" className="underline">
          Önce katalog yükleyin
        </Link>
        .
      </p>
    );
  }
  const missing = rows.filter((r) => r.bringMin === null).length;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Ürün tipine göre getirme ve alma puanı</CardTitle>
        <CardDescription>
          Görevli ürün girişinde puanı bu aralıktan seçer; dışındaki değer kabul edilmez. Aralık değişikliği önceden
          girilmiş ürünleri etkilemez.{" "}
          {missing > 0 && <span className="text-destructive">{missing} ürün tipinin aralığı tanımlı değil.</span>}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Kategori</TableHead>
              <TableHead>Ürün tipi</TableHead>
              <TableHead>Getirme alt / üst · Alma alt / üst</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.referenceCode}>
                <TableCell>{CATEGORY_LABELS[r.category]}</TableCell>
                <TableCell>
                  {r.name}
                  {r.bringMin === null && (
                    <Badge variant="outline" className="ml-2">
                      Tanımsız
                    </Badge>
                  )}
                </TableCell>
                <TableCell>
                  <RangeRow referenceCode={r.referenceCode} range={r} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
