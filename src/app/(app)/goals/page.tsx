import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageShell } from "@/components/page-shell";
import { RowAction } from "@/components/row-action";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireUser, type CurrentUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { can } from "@/lib/policy";
import { cn } from "@/lib/utils";
import {
  classRanking,
  goalProgress,
  goalStatus,
  listGoals,
  studentRanking,
  type Goal,
  type ProgressRow,
} from "@/modules/goals/service";
import { getOpenYear } from "@/modules/school/years";
import { deleteGoalAction } from "./actions";
import { GoalForm } from "./goal-form";

export default function GoalsPage({ searchParams }: PageProps<"/goals">) {
  return (
    <PageShell title="Hedefler ve sıralama">
      <Suspense fallback={<p>Yükleniyor…</p>}>
        <GoalsContent searchParams={searchParams} />
      </Suspense>
    </PageShell>
  );
}

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;
const day = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", timeZone: "UTC" });
const fmt = (d: string) => day.format(new Date(d));
// Today's calendar date in Turkey, as YYYY-MM-DD.
const todayInTurkey = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(new Date());

const STATUS = {
  ACTIVE: { label: "Devam ediyor", variant: "secondary" },
  UPCOMING: { label: "Başlamadı", variant: "outline" },
  ENDED: { label: "Bitti", variant: "outline" },
} as const;

async function GoalsContent({ searchParams }: { searchParams: PageProps<"/goals">["searchParams"] }) {
  const me = await requireUser();
  if (!can(me, { type: "report.view" })) notFound();
  const year = await getOpenYear(db);
  if (!year) return <p className="text-muted-foreground">Açık eğitim yılı yok.</p>;
  const params = await searchParams;
  const view = one(params.view) === "ranking" ? "ranking" : "goals";

  return (
    <>
      <div data-tour="goals-views" className="flex gap-2">
        {(
          [
            ["goals", "Hedefler"],
            ["ranking", `${year.name} sıralaması`],
          ] as const
        ).map(([v, label]) => (
          <Link key={v} href={`/goals?view=${v}`} className={cn("rounded-md border px-3 py-1.5 text-sm", v === view && "bg-muted font-medium")}>
            {label}
          </Link>
        ))}
      </div>
      {view === "goals" ? (
        <Goals me={me} yearId={year.id} yearStart={year.startsOn} yearEnd={year.endsOn} />
      ) : (
        <Ranking me={me} yearId={year.id} q={one(params.q)} />
      )}
    </>
  );
}

async function Goals({ me, yearId, yearStart, yearEnd }: { me: CurrentUser; yearId: string; yearStart: string; yearEnd: string }) {
  const goals = await listGoals(db, me, yearId);
  const today = todayInTurkey();
  const current = goals.filter((g) => goalStatus(g, today) !== "ENDED");
  const ended = goals.filter((g) => goalStatus(g, today) === "ENDED");
  const manager = can(me, { type: "goal.manage" });

  return (
    <>
      {manager && (
        <Card data-tour="goals-new">
          <CardHeader>
            <CardTitle>Yeni hedef</CardTitle>
            <CardDescription>
              Hedef, tarih aralığında kazanılan toplam puana göre ölçülür. Ara eşiğe ulaşanlar &quot;Hedefe
              Yaklaşanlar&quot;, hedefi geçenler &quot;Hak Kazananlar&quot; listesine girer.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <GoalForm yearStart={yearStart} yearEnd={yearEnd} />
          </CardContent>
        </Card>
      )}
      {current.length === 0 && <p className="text-sm text-muted-foreground">Devam eden ya da başlayacak hedef yok.</p>}
      {current.map((g) => (
        <GoalCard key={g.id} me={me} goal={g} today={today} manager={manager} />
      ))}
      {ended.length > 0 && (
        <details className="rounded-xl border p-4">
          <summary className="cursor-pointer text-sm font-medium">Biten hedefler ({ended.length})</summary>
          <div className="mt-4 flex flex-col gap-4">
            {ended.map((g) => (
              <GoalCard key={g.id} me={me} goal={g} today={today} manager={manager} />
            ))}
          </div>
        </details>
      )}
    </>
  );
}

async function GoalCard({ me, goal, today, manager }: { me: CurrentUser; goal: Goal; today: string; manager: boolean }) {
  const { achieved, approaching } = await goalProgress(db, me, goal);
  const status = STATUS[goalStatus(goal, today)];
  const who = goal.scope === "STUDENT" ? "öğrenci" : "sınıf";

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2">
          {goal.title}
          <Badge variant={status.variant}>{status.label}</Badge>
        </CardTitle>
        <CardDescription>
          {goal.scope === "STUDENT" ? "Her öğrenci" : "Her sınıf"} için {goal.targetPoints} puan · {fmt(goal.startsOn)} –{" "}
          {fmt(goal.endsOn)} · ara eşik %{goal.thresholdPercent} ({Math.ceil((goal.targetPoints * goal.thresholdPercent) / 100)}{" "}
          puan)
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4 md:grid-cols-2">
        <ProgressList title={`Hak Kazananlar (${achieved.length})`} rows={achieved} empty={`Henüz hedefe ulaşan ${who} yok.`} />
        <ProgressList title={`Hedefe Yaklaşanlar (${approaching.length})`} rows={approaching} empty={`Ara eşiği geçen ${who} yok.`} />
        {manager && (
          <div className="md:col-span-2">
            <RowAction
              action={deleteGoalAction}
              id={goal.id}
              label="Hedefi sil"
              variant="destructive"
              confirm={`"${goal.title}" hedefi silinsin mi? Puanlar etkilenmez.`}
            />
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function ProgressList({ title, rows, empty }: { title: string; rows: ProgressRow[]; empty: string }) {
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-sm font-medium">{title}</h3>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ul className="flex flex-col gap-1 text-sm">
          {rows.map((r) => (
            <li key={r.id} className="flex items-center justify-between gap-2 rounded-md border px-3 py-1.5">
              <span>
                {r.name}
                {r.classCode && r.classCode !== r.name && <span className="text-muted-foreground"> · {r.classCode}</span>}
              </span>
              <span className="tabular-nums">
                {r.points} puan <span className="text-muted-foreground">(%{r.percent})</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

async function Ranking({ me, yearId, q }: { me: CurrentUser; yearId: string; q?: string }) {
  const [students, classes] = await Promise.all([studentRanking(db, me, yearId, q), classRanking(db, me, yearId)]);

  return (
    <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
      <Card data-tour="goals-ranking">
        <CardHeader>
          <CardTitle>Öğrenci sıralaması</CardTitle>
          <CardDescription>Eşit puanlılar aynı sırayı paylaşır; sonraki sıra atlanmaz (1, 1, 2).</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <form className="flex gap-2">
            <input type="hidden" name="view" value="ranking" />
            <Input name="q" defaultValue={q} placeholder="Ad, soyad veya okul no" />
            <Button type="submit" variant="outline">
              Ara
            </Button>
          </form>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-14">Sıra</TableHead>
                <TableHead>Öğrenci</TableHead>
                <TableHead>Sınıf</TableHead>
                <TableHead className="text-right">Puan</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {students.map((s) => (
                <TableRow key={s.id}>
                  <TableCell className="font-medium tabular-nums">{s.place}</TableCell>
                  <TableCell>{s.name}</TableCell>
                  <TableCell>{s.class_code}</TableCell>
                  <TableCell className="text-right tabular-nums">{s.points}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {students.length === 0 && <p className="text-sm text-muted-foreground">Eşleşen öğrenci yok.</p>}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Sınıf sıralaması</CardTitle>
          <CardDescription>Toplam puana göre. Ortalama, kalabalık sınıfların avantajını görmek için bilgi amaçlıdır.</CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-14">Sıra</TableHead>
                <TableHead>Sınıf</TableHead>
                <TableHead className="text-right">Puan</TableHead>
                <TableHead className="text-right">Ort.</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {classes.map((c) => (
                <TableRow key={c.id}>
                  <TableCell className="font-medium tabular-nums">{c.place}</TableCell>
                  <TableCell>
                    {c.code} <span className="text-xs text-muted-foreground">({c.students})</span>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{c.points}</TableCell>
                  <TableCell className="text-right tabular-nums">{c.average}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
