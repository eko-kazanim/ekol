import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { PageShell } from "@/components/page-shell";
import { RowAction } from "@/components/row-action";
import { ScanToQuery } from "@/components/scanner/scan-to-query";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireUser, type CurrentUser } from "@/lib/auth/session";
import { parseCode } from "@/lib/codes";
import { db } from "@/lib/db";
import { can } from "@/lib/policy";
import {
  BONUS_STATUS_LABELS,
  getBonusSettings,
  listPendingForApprover,
  listRecentBonuses,
  proposableClassIds,
} from "@/modules/bonus/service";
import { getEnrolledStudent, listStudents } from "@/modules/school/students";
import { getOpenYear } from "@/modules/school/years";
import { approveBonusAction } from "./actions";
import { ProposeForm, RejectButton } from "./forms";

export default function BonusPage({ searchParams }: PageProps<"/bonus">) {
  return (
    <PageShell title="Bonus Puan">
      <Suspense fallback={<p>Yükleniyor…</p>}>
        <BonusContent searchParams={searchParams} />
      </Suspense>
    </PageShell>
  );
}

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;
const dateFormat = new Intl.DateTimeFormat("tr-TR", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Istanbul" });

async function BonusContent({ searchParams }: { searchParams: PageProps<"/bonus">["searchParams"] }) {
  const me = await requireUser();
  if (!can(me, { type: "bonus.view" })) notFound();
  const year = await getOpenYear(db);
  if (!year) return <p className="text-muted-foreground">Açık eğitim yılı yok.</p>;
  const params = await searchParams;
  const approver = can(me, { type: "bonus.approve" });
  const [pending, recent] = await Promise.all([approver ? listPendingForApprover(db, me) : [], listRecentBonuses(db, me)]);

  return (
    <>
      {one(params.proposed) && (
        <p className="rounded-lg border border-green-600/40 bg-green-600/5 p-3 text-sm">Öneri kaydedildi; onay bekliyor.</p>
      )}
      <Proposal me={me} yearId={year.id} q={one(params.q)} studentId={one(params.student)} />

      {approver && (
        <Card data-tour="bonus-pending">
          <CardHeader>
            <CardTitle>Onay bekleyenler ({pending.length})</CardTitle>
          </CardHeader>
          <CardContent>
            {pending.length === 0 ? (
              <p className="text-sm text-muted-foreground">Karar bekleyen öneri yok. Kendi önerileriniz burada görünmez.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Öğrenci</TableHead>
                    <TableHead>Puan</TableHead>
                    <TableHead>Gerekçe</TableHead>
                    <TableHead>Öneren</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pending.map((b) => (
                    <TableRow key={b.id}>
                      <TableCell>
                        {b.studentName} <span className="text-muted-foreground">{b.classCode}</span>
                      </TableCell>
                      <TableCell className="font-medium">{b.points}</TableCell>
                      <TableCell>{b.reason}</TableCell>
                      <TableCell className="text-xs">
                        {b.proposerName}
                        <br />
                        {dateFormat.format(b.proposedAt)}
                      </TableCell>
                      <TableCell className="flex justify-end gap-2">
                        <RowAction action={approveBonusAction} id={b.id} label="Onayla" />
                        <RejectButton id={b.id} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      )}

      <Card data-tour="bonus-recent">
        <CardHeader>
          <CardTitle>{approver ? "Son öneriler" : "Önerilerim"}</CardTitle>
        </CardHeader>
        <CardContent>
          {recent.length === 0 ? (
            <p className="text-sm text-muted-foreground">Henüz öneri yok.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Öğrenci</TableHead>
                  <TableHead>Puan</TableHead>
                  <TableHead>Gerekçe</TableHead>
                  <TableHead>Durum</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {recent.map((b) => (
                  <TableRow key={b.id}>
                    <TableCell>
                      {b.studentName} <span className="text-muted-foreground">{b.classCode}</span>
                    </TableCell>
                    <TableCell>{b.points}</TableCell>
                    <TableCell>{b.reason}</TableCell>
                    <TableCell>
                      <Badge variant={b.status === "APPROVED" ? "secondary" : b.status === "REJECTED" ? "destructive" : "outline"}>
                        {BONUS_STATUS_LABELS[b.status]}
                      </Badge>
                      {b.decisionReason && <div className="mt-1 text-xs text-muted-foreground">{b.decisionReason}</div>}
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

async function Proposal({ me, yearId, q, studentId }: { me: CurrentUser; yearId: string; q?: string; studentId?: string }) {
  const allowed = await proposableClassIds(db, me, yearId);
  if (allowed && allowed.length === 0) {
    return (
      <Card>
        <CardContent className="text-sm text-muted-foreground">
          Hesabınız henüz bir sınıfa bağlı değil; bonus önermek için okul yöneticisinden Yönetim → Sınıflar bölümünde
          bağlamasını isteyin.
        </CardContent>
      </Card>
    );
  }
  const inScope = (classroomId: string) => !allowed || allowed.includes(classroomId);

  const cardCode = q ? parseCode(q, "O") : null;
  if (cardCode) {
    const found = await getEnrolledStudent(db, me, yearId, { cardCode });
    if (found && inScope(found.classroomId)) redirect(`/bonus?student=${found.id}`);
  }
  const selected = studentId && z.uuid().safeParse(studentId).success ? await getEnrolledStudent(db, me, yearId, { id: studentId }) : null;

  if (selected && inScope(selected.classroomId)) {
    const settings = await getBonusSettings(db);
    return (
      <Card data-tour="bonus-propose">
        <CardHeader>
          <CardTitle>
            Bonus öner: {selected.firstName} {selected.lastName} · {selected.classCode}
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          <ProposeForm studentId={selected.id} maxPoints={settings.maxPerRequest} />
          <Link href="/bonus" className="text-sm underline">
            Başka öğrenci seç
          </Link>
        </CardContent>
      </Card>
    );
  }

  const results = q && !cardCode ? (await listStudents(db, me, { yearId, q })).filter((s) => inScope(s.classroomId)) : [];
  return (
    <Card data-tour="bonus-propose">
      <CardHeader>
        <CardTitle>Bonus öner</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-wrap gap-2">
          <ScanToQuery formats={["qr_code"]} />
          <form className="flex flex-1 gap-2">
            <Input name="q" defaultValue={q} placeholder={allowed ? "Sınıfınızdan öğrenci: kart, ad veya no" : "Kart kodu, ad soyad veya okul no"} />
            <Button type="submit">Bul</Button>
          </form>
        </div>
        {q && results.length === 0 && (
          <p className="text-sm text-muted-foreground">{allowed ? "Sınıfınızda eşleşen öğrenci yok." : "Öğrenci bulunamadı."}</p>
        )}
        <ul className="flex flex-col gap-1">
          {results.map((s) => (
            <li key={s.id}>
              <Link href={`/bonus?student=${s.id}`} className="flex items-center justify-between rounded-lg border p-3 hover:bg-muted/50">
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
