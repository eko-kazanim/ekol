import Link from "next/link";
import { Suspense } from "react";
import { PageShell } from "@/components/page-shell";
import { RowAction } from "@/components/row-action";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { requireUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { changedFields, FIELD_LABELS, listCorrectionRequests } from "@/modules/items/corrections";
import type { CorrectionStatus, ItemState } from "@/modules/items/schema";
import { STATUS_LABELS } from "@/modules/items/service";
import { approveCorrectionAction } from "./actions";
import { RejectButton } from "./reject-button";

export default function CorrectionsPage() {
  return (
    <PageShell title="Düzeltme talepleri">
      <Suspense fallback={<p>Yükleniyor…</p>}>
        <CorrectionsContent />
      </Suspense>
    </PageShell>
  );
}

const REQUEST_STATUS: Record<CorrectionStatus, string> = { PENDING: "Onay bekliyor", APPROVED: "Onaylandı", REJECTED: "Reddedildi" };
const dateFormat = new Intl.DateTimeFormat("tr-TR", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Istanbul" });

function show(state: ItemState, key: keyof ItemState, names: Record<string, string>) {
  const value = state[key];
  if (key === "broughtByStudentId" || key === "receivedByStudentId") return value ? (names[value as string] ?? "?") : "—";
  if (key === "status") return STATUS_LABELS[state.status];
  if (key === "attributes") return Object.entries(state.attributes).map(([k, v]) => `${k}: ${v}`).join(", ");
  return String(value);
}

async function CorrectionsContent() {
  const me = await requireUser();
  const { manager, rows, names } = await listCorrectionRequests(db, me);

  return (
    <Card>
      <CardContent>
        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">Düzeltme talebi yok.</p>
        ) : (
          <ul className="flex flex-col divide-y">
            {rows.map((r) => (
              <li key={r.id} className="flex flex-col gap-2 py-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <Link href={`/items/${r.itemId}`} className="font-medium underline">
                    {r.itemName}
                  </Link>
                  <span className="font-mono text-xs text-muted-foreground">{r.code}</span>
                  <Badge variant={r.status === "PENDING" ? "secondary" : "outline"}>{REQUEST_STATUS[r.status]}</Badge>
                </div>
                <div className="text-xs text-muted-foreground">
                  {r.requesterName} · {dateFormat.format(r.requestedAt)}
                </div>
                <ul className="flex flex-col gap-0.5">
                  {changedFields(r.before, r.after).map((k) => (
                    <li key={k}>
                      {FIELD_LABELS[k]}: <span className="text-muted-foreground line-through">{show(r.before, k, names)}</span> →{" "}
                      {show(r.after, k, names)}
                    </li>
                  ))}
                </ul>
                <div>Gerekçe: {r.reason}</div>
                {r.status !== "PENDING" && (
                  <div className="text-xs text-muted-foreground">
                    {r.deciderName}
                    {r.decisionReason && ` · ${r.decisionReason}`}
                  </div>
                )}
                {manager && r.status === "PENDING" && r.requestedBy !== me.id && (
                  <div className="flex gap-2">
                    <RowAction action={approveCorrectionAction} id={r.id} label="Onayla" />
                    <RejectButton id={r.id} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
