import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { db } from "@/lib/db";
import type { EcoMetric } from "@/modules/screen/schema";
import { classScreenData, resolveDevice, schoolScreenData, type EcoTotals } from "@/modules/screen/service";
import { AutoRefresh } from "./auto-refresh";

export const metadata: Metadata = {
  title: "Eko-Kazanım Merkezi",
  robots: { index: false, follow: false },
};

// FA §8.2 public screen. Opens with a device link (AD-20); everything rendered here is already
// masked or aggregated on the server.
export default function ScreenPage({ params }: PageProps<"/screen/[token]">) {
  return (
    <main className="flex min-h-full flex-1 flex-col gap-4 bg-background p-4 text-base sm:p-6 2xl:gap-6 2xl:p-10 2xl:text-xl">
      <Suspense fallback={<p className="text-muted-foreground">Yükleniyor…</p>}>
        <ScreenContent params={params} />
      </Suspense>
    </main>
  );
}

const timeFormat = new Intl.DateTimeFormat("tr-TR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Istanbul" });
const dayFormat = new Intl.DateTimeFormat("tr-TR", { dateStyle: "full", timeZone: "Europe/Istanbul" });
const num = (v: number, digits = 1) => v.toLocaleString("tr-TR", { maximumFractionDigits: digits });

async function ScreenContent({ params }: { params: PageProps<"/screen/[token]">["params"] }) {
  const { token } = await params;
  await connection();
  const device = await resolveDevice(db, token);
  if (!device) {
    return <Message>Bu ekran bağlantısı geçersiz ya da iptal edilmiş. Okul yönetiminden yeni bir bağlantı isteyin.</Message>;
  }
  const now = new Date();
  const header = (title: string, subtitle: string) => (
    <header className="flex flex-wrap items-end justify-between gap-2 border-b pb-3">
      <div>
        <h1 className="text-2xl font-semibold 2xl:text-4xl">{title}</h1>
        <p className="text-muted-foreground">{subtitle}</p>
      </div>
      <div className="text-right">
        <div className="text-3xl font-semibold tabular-nums 2xl:text-5xl">{timeFormat.format(now)}</div>
        <div className="text-sm text-muted-foreground 2xl:text-base">{dayFormat.format(now)}</div>
      </div>
    </header>
  );

  if (device.classroomId) {
    const data = await classScreenData(db, device.classroomId);
    if (!data) return <Message>Bu sınıf açık eğitim yılında bulunamadı.</Message>;
    return (
      <>
        <AutoRefresh />
        {header(`${data.classCode} sınıfı · Eko-Kazanım`, `${data.yearName} · Okulda ${data.classPlace ?? "–"}. sıra (${data.classCount} sınıf) · ${data.classPoints} puan`)}
        <EcoTiles eco={data.eco} equivalents={data.equivalents} caption="Sınıfımızın ekolojik katkısı" />
        <div className="grid gap-4 lg:grid-cols-[3fr_2fr] 2xl:gap-6">
          <Panel title="Sınıf sıralaması">
            <ol className="grid gap-1 sm:grid-cols-2">
              {data.students.map((s, i) => (
                <li key={i} className="flex items-center justify-between rounded-lg bg-muted/50 px-3 py-1.5">
                  <span>
                    <span className="mr-2 inline-block w-6 font-semibold tabular-nums">{s.place}.</span>
                    {s.label}
                  </span>
                  <span className="font-semibold tabular-nums">{s.points}</span>
                </li>
              ))}
            </ol>
          </Panel>
          <Panel title="Hedefler">
            {data.goals.length === 0 && <p className="text-muted-foreground">Devam eden hedef yok.</p>}
            {data.goals.map((g) => (
              <div key={g.id} className="flex flex-col gap-1 border-b pb-3 last:border-0">
                <div className="font-medium">
                  {g.title} · {g.targetPoints} puan
                </div>
                {g.scope === "CLASS" ? (
                  <Progress percent={g.classPercent ?? 0} />
                ) : (
                  <>
                    <NameList title="Hak kazananlar" items={g.achieved.map((r) => r.label)} />
                    <NameList title="Hedefe yaklaşanlar" items={g.approaching.map((r) => `${r.label} (%${r.percent})`)} />
                  </>
                )}
              </div>
            ))}
          </Panel>
        </div>
      </>
    );
  }

  const data = await schoolScreenData(db);
  if (!data) return <Message>Açık eğitim yılı yok.</Message>;
  return (
    <>
      <AutoRefresh />
      {header(`${data.schoolName} · Eko-Kazanım Merkezi`, `${data.yearName} eğitim yılı`)}
      <EcoTiles eco={data.eco} equivalents={data.equivalents} caption="Okulumuzun ekolojik kazanımı (her ürün bir kez sayılır)" />
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4 2xl:gap-6">
        <Stat label="Aktif öğrenci" value={`${data.counts.active} / ${data.counts.enrolled}`} />
        <Stat label="Bu yıl gelen ürün" value={num(data.counts.brought, 0)} />
        <Stat label="Merkezde bekleyen" value={num(data.counts.inCenter, 0)} />
        <Stat label="Yeni sahibine giden" value={num(data.counts.delivered, 0)} />
      </section>
      <div className="grid gap-4 lg:grid-cols-3 2xl:gap-6">
        <Panel title="En çok puan toplayanlar">
          <ol className="flex flex-col gap-1">
            {data.topStudents.map((s, i) => (
              <li key={i} className="flex items-center justify-between rounded-lg bg-muted/50 px-3 py-1.5">
                <span>
                  <span className="mr-2 inline-block w-6 font-semibold tabular-nums">{s.place}.</span>
                  {s.label} <span className="text-muted-foreground">· {s.classCode}</span>
                </span>
                <span className="font-semibold tabular-nums">{s.points}</span>
              </li>
            ))}
          </ol>
        </Panel>
        <Panel title="Sınıf sıralaması">
          <ol className="flex flex-col gap-1">
            {data.classes.map((c) => (
              <li key={c.code} className="flex items-center justify-between rounded-lg bg-muted/50 px-3 py-1.5">
                <span>
                  <span className="mr-2 inline-block w-6 font-semibold tabular-nums">{c.place}.</span>
                  {c.code}
                </span>
                <span className="font-semibold tabular-nums">{c.points}</span>
              </li>
            ))}
          </ol>
        </Panel>
        <Panel title="Hedefler">
          {data.goals.length === 0 && <p className="text-muted-foreground">Devam eden hedef yok.</p>}
          {data.goals.map((g) => (
            <div key={g.id} className="flex flex-col gap-1 border-b pb-3 last:border-0">
              <div className="font-medium">
                {g.title} · {g.scope === "STUDENT" ? "öğrenci" : "sınıf"} hedefi {g.targetPoints} puan
              </div>
              <NameList
                title="Hak kazananlar"
                items={g.achieved.map((r) => (r.classCode ? `${r.label} · ${r.classCode}` : r.label))}
              />
              <NameList
                title="Hedefe yaklaşanlar"
                items={g.approaching.map((r) => `${r.classCode ? `${r.label} · ${r.classCode}` : r.label} (%${r.percent})`)}
              />
            </div>
          ))}
        </Panel>
      </div>
    </>
  );
}

const ECO: { metric: EcoMetric; title: string; unit: string }[] = [
  { metric: "co2Kg", title: "Karbon (CO₂e)", unit: "kg" },
  { metric: "waterLiter", title: "Su", unit: "litre" },
  { metric: "energyKwh", title: "Enerji", unit: "kWh" },
  { metric: "wasteKg", title: "Atık", unit: "kg" },
];

function EcoTiles({
  eco,
  equivalents,
  caption,
}: {
  eco: EcoTotals;
  equivalents: { metric: EcoMetric; label: string; factor: number; source: string }[];
  caption: string;
}) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-sm font-medium text-muted-foreground 2xl:text-lg">{caption}</h2>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 2xl:gap-6">
        {ECO.map(({ metric, title, unit }) => {
          const eq = equivalents.find((e) => e.metric === metric);
          return (
            <div key={metric} className="flex flex-col gap-1 rounded-xl border border-green-600/30 bg-green-600/5 p-4">
              <span className="text-sm text-muted-foreground 2xl:text-lg">{title}</span>
              <span className="text-3xl font-semibold tabular-nums 2xl:text-6xl">
                {num(eco[metric])} <span className="text-lg font-normal 2xl:text-2xl">{unit}</span>
              </span>
              {eq && (
                <span className="text-sm 2xl:text-lg">
                  ≈ {num(eco[metric] * eq.factor, 0)} {eq.label}
                  <span className="block text-xs text-muted-foreground 2xl:text-sm">Kaynak: {eq.source}</span>
                </span>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border p-4">
      <div className="text-sm text-muted-foreground 2xl:text-lg">{label}</div>
      <div className="text-2xl font-semibold tabular-nums 2xl:text-5xl">{value}</div>
    </div>
  );
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 rounded-xl border p-4">
      <h2 className="text-lg font-semibold 2xl:text-2xl">{title}</h2>
      {children}
    </section>
  );
}

function NameList({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <div className="text-sm 2xl:text-lg">
      <span className="font-medium">{title}: </span>
      {items.join(", ")}
    </div>
  );
}

function Progress({ percent }: { percent: number }) {
  return (
    <div className="flex items-center gap-3">
      <div className="h-3 flex-1 overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full bg-green-600" style={{ width: `${Math.min(percent, 100)}%` }} />
      </div>
      <span className="tabular-nums">%{percent}</span>
    </div>
  );
}

function Message({ children }: { children: ReactNode }) {
  return <p className="m-auto max-w-md text-center text-lg text-muted-foreground">{children}</p>;
}
