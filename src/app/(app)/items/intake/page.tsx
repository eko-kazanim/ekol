import Link from "next/link";
import { Suspense } from "react";
import { z } from "zod";
import { PageShell } from "@/components/page-shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { requireUser, type CurrentUser } from "@/lib/auth/session";
import { parseCode } from "@/lib/codes";
import { db } from "@/lib/db";
import { notFound, redirect } from "next/navigation";
import { ScanToQuery } from "@/components/scanner/scan-to-query";
import { can } from "@/lib/policy";
import { CATEGORY_LABELS } from "@/modules/catalog/service";
import { listItems, weeklyBringStatus } from "@/modules/items/service";
import { getEnrolledStudent, listStudents } from "@/modules/school/students";
import { getOpenYear } from "@/modules/school/years";
import { IntakeForm } from "./intake-form";

export default function IntakePage({ searchParams }: PageProps<"/items/intake">) {
  return (
    <PageShell title="Ürün Girişi">
      <Suspense fallback={<p>Yükleniyor…</p>}>
        <IntakeContent searchParams={searchParams} />
      </Suspense>
    </PageShell>
  );
}

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;

async function IntakeContent({ searchParams }: { searchParams: PageProps<"/items/intake">["searchParams"] }) {
  const me = await requireUser();
  if (!can(me, { type: "item.work" })) notFound();
  const year = await getOpenYear(db);
  if (!year) return <p className="text-muted-foreground">Açık eğitim yılı yok.</p>;

  const params = await searchParams;
  const studentId = one(params.student);
  if (studentId && z.uuid().safeParse(studentId).success) {
    const st = await getEnrolledStudent(db, me, year.id, { id: studentId });
    if (st) return <StudentDesk me={me} student={st} />;
  }
  return <StudentPicker me={me} yearId={year.id} q={one(params.q)} />;
}

// FR-IT-02 step 1 / FR-AY-08: scan or type the card code; name or school number as the fallback.
async function StudentPicker({ me, yearId, q }: { me: CurrentUser; yearId: string; q?: string }) {
  const code = q ? parseCode(q, "O") : null;
  const byCard = code ? await getEnrolledStudent(db, me, yearId, { cardCode: code }) : null;
  // A card identifies exactly one student, so skip the result list.
  if (byCard) redirect(`/items/intake?student=${byCard.id}`);
  const results = q ? await listStudents(db, me, { yearId, q }) : [];

  return (
    <Card data-tour="intake-student">
      <CardHeader>
        <CardTitle>Öğrenciyi seçin</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-wrap gap-2">
          <ScanToQuery formats={["qr_code"]} />
          <form className="flex flex-1 gap-2">
            <Input name="q" defaultValue={q} placeholder="Kart kodu, ad soyad veya okul no" />
            <Button type="submit">Bul</Button>
          </form>
        </div>
        {q && results.length === 0 && (
          <p className="text-sm text-muted-foreground">
            {parseCode(q, "U") ? "Bu bir ürün etiketi; öğrenci kartını okutun." : "Öğrenci bulunamadı."}
          </p>
        )}
        <ul className="flex flex-col gap-1">
          {results.map((s) => (
            <li key={s.id}>
              <Link
                href={`/items/intake?student=${s.id}`}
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
      </CardContent>
    </Card>
  );
}

type DeskStudent = NonNullable<Awaited<ReturnType<typeof getEnrolledStudent>>>;

async function StudentDesk({ me, student }: { me: CurrentUser; student: DeskStudent }) {
  const [weekly, recent] = await Promise.all([
    weeklyBringStatus(db, me, student.id),
    listItems(db, me, { broughtBy: student.id }),
  ]);
  const todays = recent.filter((i) => i.createdAt.toDateString() === new Date().toDateString());

  return (
    <>
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-lg font-semibold">
              {student.firstName} {student.lastName}
            </div>
            <div className="text-sm text-muted-foreground">
              {student.classCode} · {student.schoolNumber} · Bu hafta getirdikleri:{" "}
              {weekly.map((w) => `${CATEGORY_LABELS[w.category]} ${w.used}/${w.quota}`).join(", ")}
            </div>
          </div>
          <Link href="/items/intake" className="inline-block py-2 text-sm underline">
            Öğrenciyi değiştir
          </Link>
        </CardContent>
      </Card>
      <Card>
        <CardContent>
          <IntakeForm studentId={student.id} />
        </CardContent>
      </Card>
      {todays.length > 0 && (
        <Card data-tour="intake-today">
          <CardHeader>
            <CardTitle>Bugün girilenler ({todays.length})</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2 text-sm">
            {todays.map((i) => (
              <div key={i.id} className="flex items-center justify-between">
                <span>
                  <span className="font-mono">{i.code}</span> · {i.name}
                </span>
                <a href={`/items/labels/pdf?ids=${i.id}`} target="_blank" rel="noreferrer" className="underline">
                  Etiket
                </a>
              </div>
            ))}
            {todays.length > 1 && (
              <a
                href={`/items/labels/pdf?ids=${todays.map((i) => i.id).join(",")}`}
                target="_blank"
                rel="noreferrer"
                className="self-start underline"
              >
                Hepsini tek PDF&apos;te aç
              </a>
            )}
          </CardContent>
        </Card>
      )}
    </>
  );
}
