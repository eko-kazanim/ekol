import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageShell } from "@/components/page-shell";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { can } from "@/lib/policy";
import { listClassesWithTeachers, listTeacherAccounts } from "@/modules/school/classes";
import { getOpenYear } from "@/modules/school/years";
import { TeacherSelect } from "./teacher-select";

export default function ClassesPage() {
  return (
    <PageShell title="Sınıflar ve öğretmenler">
      <Suspense fallback={<p>Yükleniyor…</p>}>
        <ClassesContent />
      </Suspense>
    </PageShell>
  );
}

async function ClassesContent() {
  const me = await requireUser();
  if (!can(me, { type: "class.manage" })) notFound();
  const year = await getOpenYear(db);
  if (!year) return <p className="text-muted-foreground">Açık eğitim yılı yok.</p>;
  const [classes, teachers] = await Promise.all([listClassesWithTeachers(db, me, year.id), listTeacherAccounts(db, me)]);

  return (
    <Card>
      <CardHeader>
        <CardTitle>{year.name}</CardTitle>
        <CardDescription>
          Her sınıfı öğretmeninin hesabına bağlayın. Öğretmen yalnız bağlı olduğu sınıfa bonus önerebilir.
          {teachers.length === 0 && (
            <>
              {" "}
              Henüz öğretmen hesabı yok;{" "}
              <Link href="/admin/users" className="underline">
                önce öğretmenleri davet edin
              </Link>
              .
            </>
          )}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Sınıf</TableHead>
              <TableHead>Excel&apos;deki öğretmen</TableHead>
              <TableHead>Bağlı hesap</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {classes.map((c) => (
              <TableRow key={c.id}>
                <TableCell className="font-medium">
                  {c.code}
                  {!c.teacherUserId && (
                    <Badge variant="outline" className="ml-2">
                      Bağlı değil
                    </Badge>
                  )}
                </TableCell>
                <TableCell>{c.teacherName}</TableCell>
                <TableCell>
                  <TeacherSelect classroomId={c.id} current={c.teacherUserId} teachers={teachers} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
