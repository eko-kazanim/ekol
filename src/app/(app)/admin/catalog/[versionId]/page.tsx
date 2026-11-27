import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { PageShell } from "@/components/page-shell";
import { RowAction } from "@/components/row-action";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { can } from "@/lib/policy";
import { catalogVersion } from "@/modules/catalog/schema";
import { CATEGORY_LABELS, listReferences } from "@/modules/catalog/service";
import { activateCatalogAction } from "../actions";

export default function CatalogVersionPage({ params }: PageProps<"/admin/catalog/[versionId]">) {
  return (
    <PageShell title="Katalog sürümü">
      <Suspense fallback={<p>Yükleniyor…</p>}>
        <VersionContent params={params} />
      </Suspense>
    </PageShell>
  );
}

const amount = (v: string) => Number(v).toLocaleString("tr-TR", { maximumFractionDigits: 3 });

async function VersionContent({ params }: { params: PageProps<"/admin/catalog/[versionId]">["params"] }) {
  const me = await requireUser();
  if (!can(me, { type: "catalog.manage" })) notFound();
  const { versionId } = await params;
  if (!z.uuid().safeParse(versionId).success) notFound();
  const [version] = await db.select().from(catalogVersion).where(eq(catalogVersion.id, versionId));
  if (!version) notFound();
  const refs = await listReferences(db, me, versionId);

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>
            {version.fileName} · {refs.length} referans
          </CardTitle>
        </CardHeader>
        {version.status === "DRAFT" && (
          <CardContent className="flex flex-col gap-2">
            <p className="text-sm text-muted-foreground">
              Aktifleştirince yeni ürün girişleri bu katalogla yapılır. Daha önce girilen ürünlerin çevresel değerleri
              değişmez.
            </p>
            <div>
              <RowAction action={activateCatalogAction} id={version.id} label="Aktifleştir" />
            </div>
          </CardContent>
        )}
      </Card>
      <Card>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Kod</TableHead>
                <TableHead>Kategori</TableHead>
                <TableHead>Ad</TableHead>
                <TableHead className="text-right">CO₂e kg</TableHead>
                <TableHead className="text-right">Su L</TableHead>
                <TableHead className="text-right">Enerji kWh</TableHead>
                <TableHead className="text-right">Atık kg</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {refs.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="font-mono text-xs">{r.referenceCode}</TableCell>
                  <TableCell>{CATEGORY_LABELS[r.category]}</TableCell>
                  <TableCell>{r.name}</TableCell>
                  <TableCell className="text-right">{amount(r.co2Kg)}</TableCell>
                  <TableCell className="text-right">{amount(r.waterLiter)}</TableCell>
                  <TableCell className="text-right">{amount(r.energyKwh)}</TableCell>
                  <TableCell className="text-right">{amount(r.wasteKg)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </>
  );
}
