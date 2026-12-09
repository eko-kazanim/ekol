import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { PageShell } from "@/components/page-shell";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { CATEGORY_LABELS } from "@/modules/catalog/service";
import { getItemDetail } from "@/modules/items/corrections";
import { STATUS_LABELS } from "@/modules/items/service";
import { CorrectionForm } from "./correction-form";

export default function ItemPage({ params }: PageProps<"/items/[id]">) {
  return (
    <PageShell title="Ürün">
      <Suspense fallback={<p>Yükleniyor…</p>}>
        <ItemContent params={params} />
      </Suspense>
    </PageShell>
  );
}

const EVENT_LABELS = { BRING: "Getirildi", DELIVER: "Teslim edildi", DROP: "Düşüldü", CORRECTION: "Düzeltildi" } as const;
const dateFormat = new Intl.DateTimeFormat("tr-TR", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Istanbul" });

async function ItemContent({ params }: { params: PageProps<"/items/[id]">["params"] }) {
  const me = await requireUser();
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) notFound();
  const detail = await getItemDetail(db, me, id.data);
  if (!detail) notFound();
  const { item, names, schoolNumbers, events, pending, openYear, canCorrect } = detail;

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-2">
            {item.name}
            <span className="font-mono text-xs text-muted-foreground">{item.code}</span>
            <Badge variant={item.status === "IN_CENTER" ? "secondary" : "outline"}>{STATUS_LABELS[item.status]}</Badge>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
            <dt className="text-muted-foreground">Kategori</dt>
            <dd>{CATEGORY_LABELS[item.category]}</dd>
            {Object.entries(item.attributes).map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-muted-foreground">{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
            <dt className="text-muted-foreground">Getiren</dt>
            <dd>{names[item.broughtByStudentId]}</dd>
            {item.receivedByStudentId && (
              <>
                <dt className="text-muted-foreground">Alan</dt>
                <dd>{names[item.receivedByStudentId]}</dd>
              </>
            )}
            <dt className="text-muted-foreground">Puan</dt>
            <dd>
              getirme {item.bringPoints} · alma {item.takePoints}
            </dd>
            <dt className="text-muted-foreground">Çevresel değer</dt>
            <dd>
              {item.co2Kg} kg CO₂e · {item.waterLiter} L su · {item.energyKwh} kWh · {item.wasteKg} kg atık
              {item.ecoEdited && " (düzeltildi)"}
            </dd>
          </dl>
        </CardContent>
      </Card>

      <Card data-tour="item-history">
        <CardHeader>
          <CardTitle>Geçmiş</CardTitle>
        </CardHeader>
        <CardContent>
          <ol className="flex flex-col gap-2 text-sm">
            {events.map((e, i) => (
              <li key={i}>
                <span className="font-medium">{EVENT_LABELS[e.type]}</span> · {dateFormat.format(e.at)} · {e.actorName}
                {e.studentFirst && ` · ${e.studentFirst} ${e.studentLast}`}
                {e.reason && <div className="text-muted-foreground">Gerekçe: {e.reason}</div>}
              </li>
            ))}
          </ol>
        </CardContent>
      </Card>

      <Card data-tour="item-correction">
        <CardHeader>
          <CardTitle>Düzeltme</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {!openYear ? (
            <p className="text-sm text-muted-foreground">Ürün kapanmış bir eğitim yılına ait; düzeltilemez.</p>
          ) : pending ? (
            <p className="text-sm">
              Bu ürün için {dateFormat.format(pending.requestedAt)} tarihli bir düzeltme talebi onay bekliyor.{" "}
              <Link href="/items/corrections" className="underline">
                Talepleri gör
              </Link>
            </p>
          ) : (
            <>
              {!canCorrect && (
                <p className="text-sm text-muted-foreground">
                  Bu düzeltme yönetici onayından sonra uygulanır.
                </p>
              )}
              <CorrectionForm
                itemId={item.id}
                yearId={item.academicYearId}
                direct={canCorrect}
                status={item.status}
                range={item.pointRange}
                values={{
                  name: item.name,
                  bringer: schoolNumbers.bringer,
                  receiver: schoolNumbers.receiver,
                  bringPoints: item.bringPoints,
                  takePoints: item.takePoints,
                  co2Kg: item.co2Kg,
                  waterLiter: item.waterLiter,
                  energyKwh: item.energyKwh,
                  wasteKg: item.wasteKg,
                }}
              />
            </>
          )}
        </CardContent>
      </Card>
    </>
  );
}
