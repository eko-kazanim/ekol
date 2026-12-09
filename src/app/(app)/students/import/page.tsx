import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageShell } from "@/components/page-shell";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { can } from "@/lib/policy";
import { getOpenYear } from "@/modules/school/years";
import { UploadForm } from "./upload-form";

export default function ImportPage() {
  return (
    <PageShell title="Öğrenci içe aktarma">
      <Suspense fallback={<p>Yükleniyor…</p>}>
        <ImportContent />
      </Suspense>
    </PageShell>
  );
}

async function ImportContent() {
  const me = await requireUser();
  if (!can(me, { type: "student.import" })) notFound();
  const year = await getOpenYear(db);
  if (!year) return <p className="text-muted-foreground">Önce Yönetim → Eğitim yılları bölümünden bir yıl açın.</p>;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{year.name} öğrenci listesi</CardTitle>
        <CardDescription>
          Dosya önce kontrol edilir ve önizlenir; onaylamadan hiçbir kayıt değişmez. Sütunlar: school_number,
          first_name, last_name, class_code, teacher_name, active (boşsa aktif).{" "}
          <a href="/students/import/template" download data-tour="import-template" className="underline">
            Boş şablonu indir
          </a>
        </CardDescription>
      </CardHeader>
      <CardContent>
        <UploadForm />
      </CardContent>
    </Card>
  );
}
