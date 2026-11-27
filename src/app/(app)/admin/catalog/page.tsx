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
import { CATALOG_COLUMNS, listCatalogVersions } from "@/modules/catalog/service";
import { CatalogUploadForm } from "./upload-form";

const STATUS = { DRAFT: "Taslak", ACTIVE: "Aktif", ARCHIVED: "Arşiv" } as const;
const dateFormat = new Intl.DateTimeFormat("tr-TR", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Istanbul" });

export default function CatalogPage() {
  return (
    <PageShell title="Çevresel katalog">
      <Suspense fallback={<p>Yükleniyor…</p>}>
        <CatalogContent />
      </Suspense>
    </PageShell>
  );
}

async function CatalogContent() {
  const me = await requireUser();
  if (!can(me, { type: "catalog.manage" })) notFound();
  const versions = await listCatalogVersions(db, me);

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Yeni katalog yükle</CardTitle>
          <CardDescription>
            Dosya kontrol edilir ve taslak olarak kaydedilir; aktifleştirene kadar ürün girişi eski katalogla
            devam eder. Sütunlar: {CATALOG_COLUMNS.join(", ")}. Kategori: book/toy/clothing veya
            kitap/oyuncak/kıyafet.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <CatalogUploadForm />
        </CardContent>
      </Card>
      <Card>
        <CardContent>
          {versions.length === 0 ? (
            <p className="text-sm text-muted-foreground">Henüz katalog yüklenmedi.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Dosya</TableHead>
                  <TableHead>Referans</TableHead>
                  <TableHead>Yüklendi</TableHead>
                  <TableHead>Durum</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {versions.map((v) => (
                  <TableRow key={v.id}>
                    <TableCell>
                      <Link href={`/admin/catalog/${v.id}`} className="underline">
                        {v.fileName}
                      </Link>
                    </TableCell>
                    <TableCell>{v.references}</TableCell>
                    <TableCell>{dateFormat.format(v.createdAt)}</TableCell>
                    <TableCell>
                      <Badge variant={v.status === "ACTIVE" ? "secondary" : "outline"}>{STATUS[v.status]}</Badge>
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
