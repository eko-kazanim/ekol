import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageShell } from "@/components/page-shell";
import { RowAction } from "@/components/row-action";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { can } from "@/lib/policy";
import { listClassesWithTeachers } from "@/modules/school/classes";
import { getOpenYear } from "@/modules/school/years";
import { ecoMetric } from "@/modules/screen/schema";
import { getNameMode, listDevices, listEquivalents } from "@/modules/screen/service";
import { revokeDeviceAction } from "./actions";
import { DeviceForm, EquivalentRow, NameModeForm } from "./forms";

export default function ScreensPage() {
  return (
    <PageShell title="Genel gösterim ekranları">
      <Suspense fallback={<p>Yükleniyor…</p>}>
        <ScreensContent />
      </Suspense>
    </PageShell>
  );
}

const dateFormat = new Intl.DateTimeFormat("tr-TR", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Istanbul" });

async function ScreensContent() {
  const me = await requireUser();
  if (!can(me, { type: "screen.manage" })) notFound();
  const year = await getOpenYear(db);
  const [devices, mode, equivalents, classes] = await Promise.all([
    listDevices(db, me),
    getNameMode(db),
    listEquivalents(db),
    year ? listClassesWithTeachers(db, me, year.id) : [],
  ]);

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Yeni ekran</CardTitle>
          <CardDescription>
            Ekran, giriş yapmadan bir bağlantıyla açılır ve 10 saniyede bir yenilenir. Yalnız maskeli isimler ve toplam
            sayılar gösterir; yönetim ekranlarına erişim vermez. Bağlantı kaybolursa ya da ele geçirilirse ekranı iptal edin.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <DeviceForm classes={classes} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Ekranlar</CardTitle>
        </CardHeader>
        <CardContent>
          {devices.length === 0 ? (
            <p className="text-sm text-muted-foreground">Henüz ekran yok.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Ad</TableHead>
                  <TableHead>Gösterir</TableHead>
                  <TableHead>Son görülme</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {devices.map((d) => (
                  <TableRow key={d.id}>
                    <TableCell className="font-medium">{d.name}</TableCell>
                    <TableCell>{d.classCode ? `${d.classCode} sınıfı` : "Tüm okul"}</TableCell>
                    <TableCell className="text-xs">{d.lastSeenAt ? dateFormat.format(d.lastSeenAt) : "Hiç açılmadı"}</TableCell>
                    <TableCell className="text-right">
                      {d.revokedAt ? (
                        <Badge variant="outline">İptal edildi</Badge>
                      ) : (
                        <RowAction
                          action={revokeDeviceAction}
                          id={d.id}
                          label="İptal et"
                          variant="destructive"
                          confirm={`"${d.name}" ekranının bağlantısı iptal edilsin mi? Ekran hemen kapanır.`}
                        />
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>İsim gösterimi</CardTitle>
          <CardDescription>Tam ad ekrana hiç gönderilmez; maskeleme sunucuda yapılır.</CardDescription>
        </CardHeader>
        <CardContent>
          <NameModeForm current={mode} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Günlük yaşam karşılıkları</CardTitle>
          <CardDescription>
            Çevre ekibinin verdiği katsayıları ve kaynaklarını girin (örn. 1 kg CO₂e ≈ 6 km araba yolu). Boş bırakılan
            ölçü için ekranda yalnız standart birim gösterilir. Karşılığı kaldırmak için &quot;ne&quot; alanını boşaltıp
            kaydedin.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {ecoMetric.enumValues.map((metric) => (
            <EquivalentRow key={metric} metric={metric} value={equivalents.find((e) => e.metric === metric)} />
          ))}
        </CardContent>
      </Card>
    </>
  );
}
