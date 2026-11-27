import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireUser } from "@/lib/auth/session";
import { userRole } from "@/lib/auth/schema";
import { db } from "@/lib/db";
import { can } from "@/lib/policy";
import { listUsersAndInvitations } from "@/modules/identity/service";
import { disableUserAction, resendInvitationAction, revokeInvitationAction } from "./actions";
import { InviteForm } from "./invite-form";
import { ROLE_LABELS } from "./labels";
import { RowAction } from "@/components/row-action";

export default function UsersPage() {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-6 p-4 sm:p-6">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Kullanıcılar ve davetler</h1>
        <Link href="/" className="text-sm underline">
          Ana sayfa
        </Link>
      </div>
      <Suspense fallback={<p>Yükleniyor…</p>}>
        <UsersContent />
      </Suspense>
    </main>
  );
}

const dateFormat = new Intl.DateTimeFormat("tr-TR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "Europe/Istanbul",
});

async function UsersContent() {
  const me = await requireUser();
  if (!can(me, { type: "user.manage" })) notFound();

  const { users, invitations } = await listUsersAndInvitations(db, me);
  const invitableRoles = userRole.enumValues.filter((role) => can(me, { type: "user.invite", role }));
  const now = new Date();

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Yeni davet</CardTitle>
        </CardHeader>
        <CardContent>
          <InviteForm roles={invitableRoles} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Bekleyen davetler</CardTitle>
        </CardHeader>
        <CardContent>
          {invitations.length === 0 ? (
            <p className="text-sm text-muted-foreground">Bekleyen davet yok.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Ad soyad</TableHead>
                  <TableHead>E-posta</TableHead>
                  <TableHead>Rol</TableHead>
                  <TableHead>Son geçerlilik</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {invitations.map((inv) => (
                  <TableRow key={inv.id}>
                    <TableCell>{inv.name}</TableCell>
                    <TableCell>{inv.email}</TableCell>
                    <TableCell>{ROLE_LABELS[inv.role]}</TableCell>
                    <TableCell>
                      {inv.expiresAt < now ? (
                        <Badge variant="destructive">Süresi doldu</Badge>
                      ) : (
                        dateFormat.format(inv.expiresAt)
                      )}
                    </TableCell>
                    <TableCell className="flex justify-end gap-2">
                      <RowAction action={resendInvitationAction} id={inv.id} label="Yeniden gönder" />
                      <RowAction
                        action={revokeInvitationAction}
                        id={inv.id}
                        label="İptal et"
                        variant="destructive"
                        confirm={`${inv.email} davetini iptal etmek istiyor musunuz?`}
                      />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Kullanıcılar</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Ad soyad</TableHead>
                <TableHead>E-posta</TableHead>
                <TableHead>Rol</TableHead>
                <TableHead>Durum</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {users.map((u) => (
                <TableRow key={u.id}>
                  <TableCell>{u.name}</TableCell>
                  <TableCell>{u.email}</TableCell>
                  <TableCell>{ROLE_LABELS[u.role]}</TableCell>
                  <TableCell>
                    <Badge variant={u.status === "ACTIVE" ? "secondary" : "outline"}>
                      {u.status === "ACTIVE" ? "Aktif" : "Pasif"}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    {u.status === "ACTIVE" &&
                      u.id !== me.id &&
                      can(me, { type: "user.disable", targetRole: u.role }) && (
                        <RowAction
                          action={disableUserAction}
                          id={u.id}
                          label="Pasifleştir"
                          variant="destructive"
                          confirm={`${u.name} hesabı pasifleştirilsin mi? Açık oturumları hemen kapanır.`}
                        />
                      )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </>
  );
}
