import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageShell } from "@/components/page-shell";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireUser } from "@/lib/auth/session";
import { can } from "@/lib/policy";

const SECTIONS = [
  { href: "/admin/users", title: "Kullanıcılar ve davetler", description: "Davet gönder, hesapları yönet." },
  { href: "/admin/years", title: "Eğitim yılları", description: "Yeni eğitim yılını aç." },
  { href: "/students/import", title: "Öğrenci içe aktarma", description: "Yıllık öğrenci listesini Excel'den yükle." },
  { href: "/admin/catalog", title: "Çevresel katalog", description: "Referans tablosunu yükle ve aktifleştir." },
  { href: "/admin/point-ranges", title: "Puan aralıkları", description: "Ürün tipine göre getirme/alma puanı sınırları." },
  { href: "/admin/quota-exceptions", title: "Kota istisnaları", description: "Haftalık alma sınırı için tek kullanımlık izin." },
  { href: "/admin/classes", title: "Sınıflar ve öğretmenler", description: "Öğretmen hesabını sınıfına bağla." },
  { href: "/admin/bonus-settings", title: "Bonus ayarları", description: "Öneri başına ve yıllık bonus sınırları." },
  { href: "/admin/screens", title: "Genel gösterim ekranları", description: "TV ve akıllı tahta bağlantıları, isim gösterimi." },
];

export default function AdminPage() {
  return (
    <PageShell title="Yönetim">
      <Suspense fallback={<p>Yükleniyor…</p>}>
        <AdminContent />
      </Suspense>
    </PageShell>
  );
}

async function AdminContent() {
  const me = await requireUser();
  if (!can(me, { type: "user.manage" })) notFound();
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {SECTIONS.map((s) => (
        <Link key={s.href} href={s.href}>
          <Card data-tour={`admin-${s.href}`} className="h-full transition-colors hover:bg-muted/50">
            <CardHeader>
              <CardTitle>{s.title}</CardTitle>
              <CardDescription>{s.description}</CardDescription>
            </CardHeader>
          </Card>
        </Link>
      ))}
    </div>
  );
}
