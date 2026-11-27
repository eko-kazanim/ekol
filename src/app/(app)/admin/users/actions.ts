"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import type { ActionState } from "@/components/action-state";
import { requireUser, type CurrentUser } from "@/lib/auth/session";
import { userRole } from "@/lib/auth/schema";
import { db, type Db } from "@/lib/db";
import { DomainError } from "@/lib/errors";
import { withIdempotency } from "@/lib/idempotency";
import { sendInvitationEmail } from "@/lib/mail";
import {
  createInvitation,
  disableUser,
  resendInvitation,
  revokeInvitation,
} from "@/modules/identity/service";

const requestId = z.uuid();
const entityId = z.string().min(1);

async function run(
  formData: FormData,
  fn: (tx: Db, me: CurrentUser) => Promise<ActionState>,
): Promise<ActionState> {
  const me = await requireUser();
  const key = requestId.safeParse(formData.get("requestId"));
  if (!key.success) return { error: "Geçersiz istek. Sayfayı yenileyip tekrar deneyin." };
  try {
    const result = await withIdempotency(db, key.data, me.id, (tx) => fn(tx, me));
    refresh();
    return result;
  } catch (error) {
    if (error instanceof DomainError) return { error: error.message };
    throw error;
  }
}

// The token is sent only after the transaction commits, and only by the request that created it;
// a replayed request returns the stored result without mailing again. The token is never stored.
async function mailAfterCommit(result: ActionState, mail: (() => Promise<void>) | null): Promise<ActionState> {
  if (!mail || result.error) return result;
  try {
    await mail();
    return result;
  } catch {
    return { ok: true, message: "Davet oluşturuldu ama e-posta gönderilemedi. Listeden yeniden gönderin." };
  }
}

const newInvitation = z.object({
  name: z.string().trim().min(2, "Ad soyad girin."),
  email: z.email("Geçerli bir e-posta girin."),
  role: z.enum(userRole.enumValues),
});

export async function createInvitationAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const input = newInvitation.safeParse(Object.fromEntries(formData));
  if (!input.success) return { error: input.error.issues[0].message };

  let mail: (() => Promise<void>) | null = null;
  const result = await run(formData, async (tx, me) => {
    const { invitation, token } = await createInvitation(tx, me, input.data);
    mail = () => sendInvitationEmail(invitation.email, invitation.name, token);
    return { ok: true, message: `${invitation.email} adresine davet gönderildi.` };
  });
  return mailAfterCommit(result, mail);
}

export async function resendInvitationAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const id = entityId.parse(formData.get("id"));
  let mail: (() => Promise<void>) | null = null;
  const result = await run(formData, async (tx, me) => {
    const { invitation, token } = await resendInvitation(tx, me, id);
    mail = () => sendInvitationEmail(invitation.email, invitation.name, token);
    return { ok: true, message: "Davet yeniden gönderildi; eski bağlantı geçersiz." };
  });
  return mailAfterCommit(result, mail);
}

export async function revokeInvitationAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const id = entityId.parse(formData.get("id"));
  return run(formData, async (tx, me) => {
    await revokeInvitation(tx, me, id);
    return { ok: true, message: "Davet iptal edildi." };
  });
}

export async function disableUserAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const id = entityId.parse(formData.get("id"));
  return run(formData, async (tx, me) => {
    await disableUser(tx, me, id);
    return { ok: true, message: "Hesap pasifleştirildi." };
  });
}
