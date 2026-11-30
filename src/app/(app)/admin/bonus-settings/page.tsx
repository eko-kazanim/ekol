import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageShell } from "@/components/page-shell";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { can } from "@/lib/policy";
import { getBonusSettings } from "@/modules/bonus/service";
import { SettingsForm } from "../../bonus/forms";

export default function BonusSettingsPage() {
  return (
    <PageShell title="Bonus ayarları">
      <Suspense fallback={<p>Yükleniyor…</p>}>
        <SettingsContent />
      </Suspense>
    </PageShell>
  );
}

async function SettingsContent() {
  const me = await requireUser();
  if (!can(me, { type: "bonus.settings" })) notFound();
  const settings = await getBonusSettings(db);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Üst sınırlar (FR-BN-03)</CardTitle>
        <CardDescription>
          Yıllık sınıra onaylanan ve onay bekleyen bonuslar birlikte sayılır. Değişiklik önceki kararları etkilemez.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <SettingsForm maxPerRequest={settings.maxPerRequest} maxPerStudentYear={settings.maxPerStudentYear} />
      </CardContent>
    </Card>
  );
}
