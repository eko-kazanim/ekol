"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import type { ActionState } from "@/components/action-state";
import { requireUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { DomainError } from "@/lib/errors";
import { withIdempotency } from "@/lib/idempotency";
import { goalScope } from "@/modules/goals/schema";
import { createGoal, deleteGoal } from "@/modules/goals/service";

const newGoal = z.object({
  requestId: z.uuid(),
  scope: z.enum(goalScope.enumValues),
  title: z.string().trim().min(2, "Hedef adı girin."),
  targetPoints: z.coerce.number().int("Hedef puan tam sayı olmalı."),
  startsOn: z.iso.date("Başlangıç tarihi girin."),
  endsOn: z.iso.date("Bitiş tarihi girin."),
  thresholdPercent: z.coerce.number().int("Ara eşik tam sayı olmalı."),
});

export async function createGoalAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const me = await requireUser();
  const input = newGoal.safeParse(Object.fromEntries(formData));
  if (!input.success) return { error: input.error.issues[0].message };
  const { requestId, ...values } = input.data;
  try {
    const result = await withIdempotency(db, requestId, me.id, async (tx) => {
      const row = await createGoal(tx, me, values);
      return { ok: true, message: `"${row.title}" hedefi oluşturuldu.` };
    });
    refresh();
    return result;
  } catch (error) {
    if (error instanceof DomainError) return { error: error.message };
    throw error;
  }
}

const removal = z.object({ requestId: z.uuid(), id: z.uuid() });

export async function deleteGoalAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const me = await requireUser();
  const input = removal.safeParse(Object.fromEntries(formData));
  if (!input.success) return { error: "Geçersiz istek." };
  try {
    const result = await withIdempotency(db, input.data.requestId, me.id, async (tx) => {
      await deleteGoal(tx, me, input.data.id);
      return { ok: true };
    });
    refresh();
    return result;
  } catch (error) {
    if (error instanceof DomainError) return { error: error.message };
    throw error;
  }
}
