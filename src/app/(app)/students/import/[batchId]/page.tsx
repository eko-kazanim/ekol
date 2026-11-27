import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { PageShell } from "@/components/page-shell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { DomainError } from "@/lib/errors";
import { can } from "@/lib/policy";
import { previewImportBatch } from "@/modules/school/student-import";
import { RowAction } from "@/components/row-action";
import { applyAction, discardAction } from "../actions";

export default function PreviewPage({ params }: PageProps<"/students/import/[batchId]">) {
  return (
    <PageShell title="İçe aktarma önizlemesi">
      <Suspense fallback={<p>Yükleniyor…</p>}>
        <Preview params={params} />
      </Suspense>
    </PageShell>
  );
}

const PREVIEW_ROWS = 50;

async function Preview({ params }: { params: PageProps<"/students/import/[batchId]">["params"] }) {
  const me = await requireUser();
  if (!can(me, { type: "student.import" })) notFound();
  const { batchId } = await params;
  if (!z.uuid().safeParse(batchId).success) notFound();

  let preview;
  try {
    preview = await previewImportBatch(db, me, batchId);
  } catch (error) {
    if (error instanceof DomainError) notFound();
    throw error;
  }
  const { batch, year, summary } = preview;
  const hasErrors = batch.errors.length > 0;

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>
            {batch.fileName} → {year.name}
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-3">
            <Stat label="Satır" value={summary.total} />
            <Stat label="Yeni öğrenci" value={summary.created} />
            <Stat label="Önceki yıldan eşleşen" value={summary.matched} />
            <Stat label="Bu yıla kaydedilecek" value={summary.enrolled} />
            <Stat label="Pasif (kaydedilmeyecek)" value={summary.inactive} />
            <Stat label="Sınıf" value={summary.classes} />
          </dl>
          <div className="flex gap-2">
            {!hasErrors && <RowAction action={applyAction} id={batch.id} label="Onayla ve aktar" variant="outline" />}
            <RowAction action={discardAction} id={batch.id} label="Vazgeç" variant="destructive" />
          </div>
        </CardContent>
      </Card>

      {hasErrors && (
        <Card>
          <CardHeader>
            <CardTitle className="text-destructive">
              {batch.errors.length} hatalı satır: dosyayı düzeltip yeniden yükleyin
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-20">Satır</TableHead>
                  <TableHead>Hata</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {batch.errors.map((e, i) => (
                  <TableRow key={i}>
                    <TableCell>{e.line || "–"}</TableCell>
                    <TableCell>{e.message}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {batch.rows.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>
              Geçerli satırlar {batch.rows.length > PREVIEW_ROWS && `(ilk ${PREVIEW_ROWS})`}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Satır</TableHead>
                  <TableHead>Okul no</TableHead>
                  <TableHead>Ad soyad</TableHead>
                  <TableHead>Sınıf</TableHead>
                  <TableHead>Öğretmen</TableHead>
                  <TableHead>Aktif</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {batch.rows.slice(0, PREVIEW_ROWS).map((r) => (
                  <TableRow key={r.line}>
                    <TableCell>{r.line}</TableCell>
                    <TableCell>{r.schoolNumber}</TableCell>
                    <TableCell>
                      {r.firstName} {r.lastName}
                    </TableCell>
                    <TableCell>{r.classCode}</TableCell>
                    <TableCell>{r.teacherName}</TableCell>
                    <TableCell>{r.active ? "Evet" : "Hayır"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg border p-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-lg font-semibold">{value}</dd>
    </div>
  );
}
