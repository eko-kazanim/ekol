import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageShell } from "@/components/page-shell";
import { RowAction } from "@/components/row-action";
import { ScanToQuery } from "@/components/scanner/scan-to-query";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { can } from "@/lib/policy";
import { cn } from "@/lib/utils";
import { productCategory, type ProductCategory } from "@/modules/catalog/schema";
import { CATEGORY_LABELS } from "@/modules/catalog/service";
import { listRecipients } from "@/modules/items/delivery";
import { listItems, STATUS_LABELS } from "@/modules/items/service";
import { markPrintedAction } from "./actions";
import { DropButton } from "./drop-button";
import { PhotoButton } from "./photo-button";

const VIEWS = {
  center: { label: "Merkezdekiler" },
  pending: { label: "Etiket bekleyenler" },
  all: { label: "Tümü" },
} as const;
type View = keyof typeof VIEWS;

export default function ItemsPage({ searchParams }: PageProps<"/items">) {
  return (
    <PageShell title="Ürünler">
      <Suspense fallback={<p>Yükleniyor…</p>}>
        <ItemsContent searchParams={searchParams} />
      </Suspense>
    </PageShell>
  );
}

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;
const dateFormat = new Intl.DateTimeFormat("tr-TR", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Istanbul" });

async function ItemsContent({ searchParams }: { searchParams: PageProps<"/items">["searchParams"] }) {
  const me = await requireUser();
  if (!can(me, { type: "item.work" })) notFound();
  const params = await searchParams;
  const viewParam = one(params.view);
  const view: View = viewParam && viewParam in VIEWS ? (viewParam as View) : "center";
  const categoryParam = one(params.category);
  const category = productCategory.enumValues.includes(categoryParam as ProductCategory)
    ? (categoryParam as ProductCategory)
    : undefined;
  const q = one(params.q);

  const items = await listItems(db, me, {
    status: view === "center" ? "IN_CENTER" : undefined,
    pendingLabels: view === "pending",
    category,
    q,
  });
  const ids = items.map((i) => i.id).join(",");
  const recipients = await listRecipients(
    db,
    me,
    items.filter((i) => i.status === "DELIVERED").map((i) => i.id),
  );

  return (
    <>
      <div className="flex flex-wrap gap-2">
        {(Object.keys(VIEWS) as View[]).map((v) => (
          <Link
            key={v}
            href={`/items?view=${v}`}
            className={cn("rounded-md border px-3 py-1.5 text-sm", v === view && "bg-muted font-medium")}
          >
            {VIEWS[v].label}
          </Link>
        ))}
      </div>

      <form className="flex flex-wrap items-end gap-2">
        <input type="hidden" name="view" value={view} />
        <select
          name="category"
          defaultValue={category ?? ""}
          aria-label="Kategori"
          className="h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm"
        >
          <option value="">Tüm kategoriler</option>
          {productCategory.enumValues.map((c) => (
            <option key={c} value={c}>
              {CATEGORY_LABELS[c]}
            </option>
          ))}
        </select>
        <Input name="q" defaultValue={q} placeholder="Ürün kodu veya adı" className="w-56" />
        <Button type="submit" variant="outline">
          Ara
        </Button>
        {/* A scanned label may belong to a delivered or dropped item, so search all statuses. */}
        <ScanToQuery formats={["qr_code"]} extra={{ view: "all" }} />
      </form>

      {view === "pending" && items.length > 0 && (
        <Card>
          <CardContent className="flex flex-wrap items-center gap-3 text-sm">
            <span>{items.length} etiket basılmayı bekliyor.</span>
            <a href={`/items/labels/pdf?ids=${ids}&format=a4`} target="_blank" rel="noreferrer" className="underline">
              A4 PDF
            </a>
            <a href={`/items/labels/pdf?ids=${ids}&format=thermal`} target="_blank" rel="noreferrer" className="underline">
              Etiket yazıcısı PDF
            </a>
            {/* Browsers do not report print results, so staff confirm by hand (AGENTS.md rule 5). */}
            <RowAction
              action={markPrintedAction}
              id={ids}
              label="Bunların hepsi basıldı"
              confirm="Listedeki tüm etiketler basıldı olarak işaretlensin mi?"
            />
          </CardContent>
        </Card>
      )}

      <Card>
        <CardContent>
          {items.length === 0 ? (
            <p className="text-sm text-muted-foreground">Ürün yok.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Kod</TableHead>
                  <TableHead>Ad</TableHead>
                  <TableHead>Kategori</TableHead>
                  <TableHead>Durum</TableHead>
                  <TableHead>Giriş</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((i) => (
                  <TableRow key={i.id}>
                    <TableCell className="font-mono text-xs">{i.code}</TableCell>
                    <TableCell>{i.name}</TableCell>
                    <TableCell>{CATEGORY_LABELS[i.category]}</TableCell>
                    <TableCell>
                      <Badge variant={i.status === "IN_CENTER" ? "secondary" : "outline"}>{STATUS_LABELS[i.status]}</Badge>
                      {!i.labelPrintedAt && (
                        <Badge variant="outline" className="ml-1">
                          Etiket bekliyor
                        </Badge>
                      )}
                      {recipients.has(i.id) && (
                        <div className="mt-1 text-xs text-muted-foreground">
                          → {recipients.get(i.id)!.name}, {dateFormat.format(recipients.get(i.id)!.at)}
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="text-xs">{dateFormat.format(i.createdAt)}</TableCell>
                    <TableCell className="flex items-start justify-end gap-2">
                      <PhotoButton id={i.id} hasPhoto={Boolean(i.photoKey)} />
                      <a href={`/items/labels/pdf?ids=${i.id}`} target="_blank" rel="noreferrer" className="text-sm underline">
                        Etiket
                      </a>
                      {i.status === "IN_CENTER" && <DropButton id={i.id} code={i.code} />}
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
