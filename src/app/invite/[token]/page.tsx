import { connection } from "next/server";
import { Suspense } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { db } from "@/lib/db";
import { findValidInvitation } from "@/modules/identity/service";
import { AcceptForm } from "./accept-form";
import { acceptInvitationAction } from "./actions";

export default function InvitePage({ params }: PageProps<"/invite/[token]">) {
  return (
    <main className="flex flex-1 items-center justify-center p-4">
      <Card className="w-full max-w-sm">
        <Suspense fallback={<CardContent>Yükleniyor…</CardContent>}>
          <InviteContent params={params} />
        </Suspense>
      </Card>
    </main>
  );
}

async function InviteContent({ params }: { params: PageProps<"/invite/[token]">["params"] }) {
  const { token } = await params;
  // Validity depends on the current time, so this must render per request, never prerendered.
  await connection();
  const invitation = await findValidInvitation(db, token);

  if (!invitation) {
    return (
      <CardHeader>
        <CardTitle>Davet geçersiz</CardTitle>
        <CardDescription>
          Bu bağlantı kullanılmış, iptal edilmiş ya da süresi dolmuş. Yöneticinizden yeni bir davet isteyin.
        </CardDescription>
      </CardHeader>
    );
  }

  return (
    <>
      <CardHeader>
        <CardTitle>Hoş geldiniz, {invitation.name}</CardTitle>
        <CardDescription>{invitation.email} için parolanızı belirleyin.</CardDescription>
      </CardHeader>
      <CardContent>
        <AcceptForm action={acceptInvitationAction.bind(null, token)} />
      </CardContent>
    </>
  );
}
