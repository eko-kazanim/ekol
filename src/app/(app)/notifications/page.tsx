import { Suspense } from "react";
import { PageShell } from "@/components/page-shell";
import { RowAction } from "@/components/row-action";
import { Card, CardContent } from "@/components/ui/card";
import { requireUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { formatDateTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import { listNotifications } from "@/modules/notifications/service";
import { markAllReadAction } from "./actions";

export default function NotificationsPage() {
  return (
    <PageShell title="Bildirimler">
      <Suspense fallback={<p>Yükleniyor…</p>}>
        <NotificationsContent />
      </Suspense>
    </PageShell>
  );
}

async function NotificationsContent() {
  const me = await requireUser();
  const rows = await listNotifications(db, me);
  const unread = rows.filter((r) => !r.readAt).length;

  if (rows.length === 0) return <p className="text-muted-foreground">Bildirim yok.</p>;
  return (
    <>
      {unread > 0 && (
        <div className="-mt-2 flex items-center justify-between gap-2">
          <span className="text-sm text-muted-foreground">{unread} okunmamış</span>
          <RowAction action={markAllReadAction} id="all" label="Tümünü okundu yap" />
        </div>
      )}
      <Card>
        <CardContent className="flex flex-col divide-y">
          {/* A plain link, not <Link>: the full load also redraws the menu, so the bell count drops.
              A client navigation would keep the shared layout and its stale count. */}
          {rows.map((n) => (
            <a
              key={n.id}
              href={`/notifications/${n.id}`}
              className={cn("flex items-start gap-3 py-3 hover:bg-muted/50", !n.readAt && "font-medium")}
            >
              <span
                className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.readAt ? "bg-transparent" : "bg-destructive")}
                aria-label={n.readAt ? undefined : "Okunmamış"}
              />
              <span className="flex flex-1 flex-col gap-0.5">
                <span className="text-sm">{n.title}</span>
                <span className="text-xs font-normal text-muted-foreground">{formatDateTime(n.createdAt)}</span>
              </span>
            </a>
          ))}
        </CardContent>
      </Card>
    </>
  );
}
