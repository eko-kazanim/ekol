"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import type { ActionState } from "@/components/action-state";
import { requireUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { withIdempotency } from "@/lib/idempotency";
import { markAllRead } from "@/modules/notifications/service";

const input = z.object({ requestId: z.uuid() });

export async function markAllReadAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const me = await requireUser();
  const parsed = input.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Geçersiz istek." };
  const result = await withIdempotency(db, parsed.data.requestId, me.id, async (tx) => {
    await markAllRead(tx, me);
    return { ok: true };
  });
  refresh();
  return result;
}
