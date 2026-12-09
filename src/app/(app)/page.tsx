import Link from "next/link";
import { Suspense } from "react";
import { PageShell } from "@/components/page-shell";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { requireUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { can } from "@/lib/policy";
import { getOpenYear } from "@/modules/school/years";
import { NAV_ITEMS } from "./nav-items";

export default function Home() {
  return (
    <PageShell title="Ana Sayfa">
      <Suspense fallback={<p>Yükleniyor…</p>}>
        <HomeContent />
      </Suspense>
    </PageShell>
  );
}

async function HomeContent() {
  const me = await requireUser();
  const year = await getOpenYear(db);
  const tiles = NAV_ITEMS.filter((item) => item.href !== "/" && item.action && can(me, item.action));

  return (
    <>
      <p>
        Hoş geldiniz, {me.name}.{" "}
        {year ? (
          <span className="text-muted-foreground">Açık eğitim yılı: {year.name}</span>
        ) : (
          <span className="text-destructive">Açık eğitim yılı yok.</span>
        )}
      </p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {tiles.map((item) => (
          <Link key={item.href} href={item.href}>
            <Card data-tour={`tile-${item.href}`} className="transition-colors hover:bg-muted/50">
              <CardHeader>
                <CardTitle>{item.label}</CardTitle>
              </CardHeader>
            </Card>
          </Link>
        ))}
      </div>
    </>
  );
}
