import Link from "next/link";
import { Suspense } from "react";
import { PageShell } from "@/components/page-shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { can } from "@/lib/policy";
import { listClassrooms, listStudents } from "@/modules/school/students";
import { getOpenYear } from "@/modules/school/years";

export default function StudentsPage({ searchParams }: PageProps<"/students">) {
  return (
    <PageShell title="Öğrenciler">
      <Suspense fallback={<p>Yükleniyor…</p>}>
        <StudentsContent searchParams={searchParams} />
      </Suspense>
    </PageShell>
  );
}

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;

async function StudentsContent({ searchParams }: { searchParams: PageProps<"/students">["searchParams"] }) {
  const me = await requireUser();
  const year = await getOpenYear(db);
  if (!year) {
    return <p className="text-muted-foreground">Açık eğitim yılı yok. Yönetim → Eğitim yılları bölümünden açın.</p>;
  }

  const params = await searchParams;
  const classroomId = one(params.classroom);
  const q = one(params.q);
  const [classes, students] = await Promise.all([
    listClassrooms(db, me, year.id),
    listStudents(db, me, { yearId: year.id, classroomId, q }),
  ]);

  if (classes.length === 0) {
    return (
      <p className="text-muted-foreground">
        {year.name} için henüz öğrenci aktarılmadı.{" "}
        {can(me, { type: "student.import" }) && (
          <Link href="/students/import" data-tour="students-import" className="underline">
            Excel ile içe aktar
          </Link>
        )}
      </p>
    );
  }

  return (
    <>
      <form data-tour="students-filter" className="flex flex-wrap items-end gap-2">
        <select
          name="classroom"
          defaultValue={classroomId ?? ""}
          aria-label="Sınıf"
          className="h-11 sm:h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm"
        >
          <option value="">Tüm sınıflar</option>
          {classes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.code} – {c.teacherName}
            </option>
          ))}
        </select>
        <Input name="q" defaultValue={q} placeholder="Ad, soyad veya okul no" className="w-56" />
        <Button type="submit" variant="outline">
          Ara
        </Button>
        {classroomId && (
          <Link href={`/students/cards?classroom=${classroomId}`} data-tour="students-cards" className="ml-auto text-sm underline">
            Bu sınıfın QR kartlarını yazdır
          </Link>
        )}
      </form>

      <Card data-tour="students-list">
        <CardContent>
          {students.length === 0 ? (
            <p className="text-sm text-muted-foreground">Eşleşen öğrenci yok.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Sınıf</TableHead>
                  <TableHead>Okul no</TableHead>
                  <TableHead>Ad soyad</TableHead>
                  <TableHead>Kart kodu</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {students.map((s) => (
                  <TableRow key={s.id}>
                    <TableCell>{s.classCode}</TableCell>
                    <TableCell>{s.schoolNumber}</TableCell>
                    <TableCell>
                      {s.firstName} {s.lastName}
                    </TableCell>
                    <TableCell className="font-mono text-xs">{s.cardCode}</TableCell>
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
