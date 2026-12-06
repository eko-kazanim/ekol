"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import type { ActionState } from "@/components/action-state";
import { requireUser, type CurrentUser } from "@/lib/auth/session";
import { db, type Db } from "@/lib/db";
import { DomainError } from "@/lib/errors";
import { withIdempotency } from "@/lib/idempotency";
import { approveCorrection, rejectCorrection } from "@/modules/items/corrections";

const decision = z.object({ requestId: z.uuid(), id: z.uuid(), reason: z.string().optional() });

async function decide(
  formData: FormData,
  fn: (id: string, reason: string, tx: Db, me: CurrentUser) => Promise<string>,
): Promise<ActionState> {
  const me = await requireUser();
  const input = decision.safeParse(Object.fromEntries(formData));
  if (!input.success) return { error: "Geçersiz istek." };
  try {
    const result = await withIdempotency(db, input.data.requestId, me.id, async (tx) => ({
      ok: true,
      message: await fn(input.data.id, input.data.reason ?? "", tx, me),
    }));
    refresh();
    return result;
  } catch (error) {
    if (error instanceof DomainError) return { error: error.message };
    throw error;
  }
}

export async function approveCorrectionAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return decide(formData, async (id, _reason, tx, me) => {
    await approveCorrection(tx, me, id);
    return "Onaylandı";
  });
}

export async function rejectCorrectionAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return decide(formData, async (id, reason, tx, me) => {
    await rejectCorrection(tx, me, id, reason);
    return "Reddedildi";
  });
}
