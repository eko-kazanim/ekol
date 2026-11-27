"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import type { ActionState } from "@/components/action-state";
import { requireUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { DomainError } from "@/lib/errors";
import { withIdempotency } from "@/lib/idempotency";
import { dropItem, markLabelsPrinted } from "@/modules/items/service";

const drop = z.object({ requestId: z.uuid(), id: z.uuid(), reason: z.string().trim().min(3, "Gerekçe girin.") });

export async function dropItemAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const me = await requireUser();
  const input = drop.safeParse(Object.fromEntries(formData));
  if (!input.success) return { error: input.error.issues[0].message };
  try {
    const result = await withIdempotency(db, input.data.requestId, me.id, async (tx) => {
      await dropItem(tx, me, input.data.id, input.data.reason);
      return { ok: true, message: "Ürün merkezden çıkarıldı." };
    });
    refresh();
    return result;
  } catch (error) {
    if (error instanceof DomainError) return { error: error.message };
    throw error;
  }
}

const printed = z.object({
  requestId: z.uuid(),
  id: z.string().transform((v) => v.split(",")).pipe(z.array(z.uuid()).max(200)),
});

export async function markPrintedAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const me = await requireUser();
  const input = printed.safeParse(Object.fromEntries(formData));
  if (!input.success) return { error: "Geçersiz istek." };
  const result = await withIdempotency(db, input.data.requestId, me.id, async (tx) => {
    await markLabelsPrinted(tx, me, input.data.id);
    return { ok: true };
  });
  refresh();
  return result;
}
