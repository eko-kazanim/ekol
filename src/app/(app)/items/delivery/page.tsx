import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { z } from "zod";
import { PageShell } from "@/components/page-shell";
import { ScanToQuery } from "@/components/scanner/scan-to-query";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { requireUser, type CurrentUser } from "@/lib/auth/session";
import { parseCode } from "@/lib/codes";
import { db } from "@/lib/db";
import { can } from "@/lib/policy";
import { CATEGORY_LABELS } from "@/modules/catalog/service";
import { previewDelivery } from "@/modules/items/delivery";
import { listItems, STATUS_LABELS } from "@/modules/items/service";
import { getEnrolledStudent, listStudents } from "@/modules/school/students";
import { getOpenYear } from "@/modules/school/years";
import { DeliverForm } from "./deliver-form";

export default function DeliveryPage({ searchParams }: PageProps<"/items/delivery">) {
  return (
    <PageShell title="Ürün Teslimi">
      <Suspense fallback={<p>Yükleniyor…</p>}>
        <DeliveryContent searchParams={searchParams} />
      </Suspense>
    </PageShell>
  );
}

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;
const uuid = (v?: string) => (v && z.uuid().safeParse(v).success ? v : undefined);

function deliveryUrl(params: { item?: string; student?: string }) {
  const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v) as [string, string][]);
  return `/items/delivery${q.size ? `?${q}` : ""}`;
}

// FA §7.3: item first, then the student card, then confirm.
async function DeliveryContent({ searchParams }: { searchParams: PageProps<"/items/delivery">["searchParams"] }) {
  const me = await requireUser();
  if (!can(me, { type: "item.work" })) notFound();
  const year = await getOpenYear(db);
  if (!year) return <p className="text-muted-foreground">Açık eğitim yılı yok.</p>;

  const params = await searchParams;
  const q = one(params.q);
  let itemId = uuid(one(params.item));
  let studentId = uuid(one(params.student));
  const done = one(params.done);
  const last = uuid(one(params.last));

  // A scanned or typed code moves to the next step; it can be an item label or a student card.
  if (q) {
    const itemCode = parseCode(q, "U");
    const cardCode = parseCode(q, "O");
    if (itemCode) {
      const [found] = await listItems(db, me, { q: itemCode });
      if (found) redirect(deliveryUrl({ item: found.id, student: studentId }));
    } else if (cardCode && itemId) {
      const found = await getEnrolledStudent(db, me, year.id, { cardCode });
      if (found) redirect(deliveryUrl({ item: itemId, student: found.id }));
    }
  }

  const [item] = itemId ? await listItems(db, me, { ids: [itemId] }) : [];
  const st = studentId ? await getEnrolledStudent(db, me, year.id, { id: studentId }) : null;
  if (!item) itemId = undefined;
  if (!st) studentId = undefined;

  const banner = done && (
    <Card className="border-green-600/40 bg-green-600/5">
      <CardContent className="flex flex-wrap items-center gap-3 text-sm">
        <span>
          <strong className="font-mono">{done}</strong> teslim edildi.
        </span>
        {last && (
          <Link href={deliveryUrl({ student: last })} className="underline">
            Aynı öğrenciye başka ürün
          </Link>
        )}
      </CardContent>
    </Card>
  );

  if (!item) {
    return (
      <>
        {banner}
        <Step title="1. Ürünü okutun">
          {st && (
            <p className="text-sm">
              Öğrenci seçili: <strong>{st.firstName} {st.lastName}</strong> ({st.classCode}){" "}
              <Link href="/items/delivery" className="underline">
                kaldır
              </Link>
            </p>
          )}
          <CodeInput placeholder="Ürün kodu, örn. U-K7M-4QZ8" hidden={{ student: studentId }} />
          {q && (
            <p className="text-sm text-muted-foreground">
              {parseCode(q, "O") ? "Bu bir öğrenci kartı; önce ürün etiketini okutun." : "Ürün bulunamadı."}
            </p>
          )}
        </Step>
      </>
    );
  }

  const itemCard = (
    <Card>
      <CardContent className="flex gap-4">
        {item.photoKey && (
          // eslint-disable-next-line @next/next/no-img-element -- authenticated route, not a static asset
          <img src={`/items/${item.id}/photo`} alt="" className="size-20 rounded-md object-cover" />
        )}
        <div className="flex flex-col gap-1">
          <div className="font-medium">{item.name}</div>
          <div className="text-sm text-muted-foreground">
            <span className="font-mono">{item.code}</span> · {CATEGORY_LABELS[item.category]} · alma puanı {item.takePoints}
          </div>
          <div>
            <Badge variant={item.status === "IN_CENTER" ? "secondary" : "destructive"}>{STATUS_LABELS[item.status]}</Badge>
          </div>
        </div>
        <Link href={deliveryUrl({ student: studentId })} className="ml-auto inline-block py-2 text-sm underline">
          Ürünü değiştir
        </Link>
      </CardContent>
    </Card>
  );

  // FR-DL-06 / AC-23: a closed item stops here and shows its state.
  if (item.status !== "IN_CENTER") {
    return (
      <>
        {itemCard}
        <p className="text-sm text-destructive">Bu ürün merkezde değil; teslim edilemez.</p>
      </>
    );
  }

  if (!st) {
    return (
      <>
        {itemCard}
        <StudentStep me={me} yearId={year.id} itemId={item.id} q={q && !parseCode(q, "U") ? q : undefined} />
      </>
    );
  }

  const check = await previewDelivery(db, me, item.id, st.id);
  const quotaFull = check.quota.used >= check.quota.limit;
  const canOverride = quotaFull && !check.quota.hasException && can(me, { type: "quota.exception" });
  const blocked = !check.enrolled || check.isBringer || (quotaFull && !check.quota.hasException && !canOverride);

  return (
    <>
      {itemCard}
      <Step title="3. Kontrol ve teslim">
        <p>
          <strong>
            {st.firstName} {st.lastName}
          </strong>{" "}
          · {st.classCode} · {st.schoolNumber}{" "}
          <Link href={deliveryUrl({ item: item.id })} className="inline-block py-2 text-sm underline">
            öğrenciyi değiştir
          </Link>
        </p>
        <ul className="flex flex-col gap-1 text-sm">
          <Check ok={check.enrolled}>Öğrenci bu yıl kayıtlı</Check>
          <Check ok={!check.isBringer}>
            {check.isBringer ? "Bu ürünü bu öğrenci getirdi; kendisi alamaz" : "Ürünü getiren öğrenci değil"}
          </Check>
          <Check ok={!quotaFull || check.quota.hasException}>
            {CATEGORY_LABELS[item.category]} bu hafta {check.quota.used}/{check.quota.limit}
            {quotaFull && (check.quota.hasException ? " · yönetici istisnası kullanılacak" : " · haftalık sınır doldu")}
          </Check>
        </ul>
        {quotaFull && !check.quota.hasException && !canOverride && (
          <p className="text-sm text-muted-foreground">Bir yönetici Yönetim → Kota istisnaları bölümünden istisna verebilir.</p>
        )}
        <DeliverForm itemId={item.id} studentId={st.id} needsException={canOverride} blocked={blocked} />
      </Step>
    </>
  );
}

async function StudentStep({ me, yearId, itemId, q }: { me: CurrentUser; yearId: string; itemId: string; q?: string }) {
  const results = q && !parseCode(q, "O") ? await listStudents(db, me, { yearId, q }) : [];
  return (
    <Step title="2. Öğrenci kartını okutun">
      <CodeInput placeholder="Kart kodu, ad soyad veya okul no" hidden={{ item: itemId }} />
      {q && results.length === 0 && <p className="text-sm text-muted-foreground">Öğrenci bulunamadı.</p>}
      <ul className="flex flex-col gap-1">
        {results.map((s) => (
          <li key={s.id}>
            <Link
              href={deliveryUrl({ item: itemId, student: s.id })}
              className="flex items-center justify-between rounded-lg border p-3 hover:bg-muted/50"
            >
              <span>
                {s.firstName} {s.lastName}
              </span>
              <span className="text-sm text-muted-foreground">
                {s.classCode} · {s.schoolNumber}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Step>
  );
}

function Step({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card data-tour="delivery-step">
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">{children}</CardContent>
    </Card>
  );
}

function CodeInput({ placeholder, hidden }: { placeholder: string; hidden: Record<string, string | undefined> }) {
  return (
    <div className="flex flex-wrap gap-2">
      <ScanToQuery formats={["qr_code"]} />
      <form className="flex flex-1 gap-2">
        {Object.entries(hidden).map(([k, v]) => v && <input key={k} type="hidden" name={k} value={v} />)}
        <Input name="q" placeholder={placeholder} />
        <Button type="submit">Bul</Button>
      </form>
    </div>
  );
}

function Check({ ok, children }: { ok: boolean; children: ReactNode }) {
  return (
    <li className={ok ? "text-green-700 dark:text-green-400" : "text-destructive"}>
      {ok ? "✓" : "✗"} {children}
    </li>
  );
}
