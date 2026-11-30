"use server";

import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { z } from "zod";
import type { ActionState } from "@/components/action-state";
import { requireUser, type CurrentUser } from "@/lib/auth/session";
import { db, type Db } from "@/lib/db";
import { DomainError } from "@/lib/errors";
import { withIdempotency } from "@/lib/idempotency";
import { approveBonus, proposeBonus, rejectBonus, updateBonusSettings } from "@/modules/bonus/service";

async function run(requestId: string, fn: (tx: Db, me: CurrentUser) => Promise<ActionState>): Promise<ActionState> {
  const me = await requireUser();
  try {
    const result = await withIdempotency(db, requestId, me.id, (tx) => fn(tx, me));
    refresh();
    return result;
  } catch (error) {
    if (error instanceof DomainError) return { error: error.message };
    throw error;
  }
}

const proposal = z.object({
  requestId: z.uuid(),
  studentId: z.uuid(),
  points: z.coerce.number().int("Puan tam sayı olmalı."),
  reason: z.string().trim().min(3, "Gerekçe girin."),
});

export async function proposeBonusAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const input = proposal.safeParse(Object.fromEntries(formData));
  if (!input.success) return { error: input.error.issues[0].message };
  const { requestId, ...bonus } = input.data;
  const result = await run(requestId, async (tx, me) => {
    await proposeBonus(tx, me, bonus);
    return { ok: true };
  });
  if (result.error) return result;
  redirect("/bonus?proposed=1");
}

const decision = z.object({ requestId: z.uuid(), id: z.uuid(), reason: z.string().optional() });

export async function approveBonusAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const input = decision.safeParse(Object.fromEntries(formData));
  if (!input.success) return { error: "Geçersiz istek." };
  return run(input.data.requestId, async (tx, me) => {
    await approveBonus(tx, me, input.data.id);
    return { ok: true, message: "Onaylandı" };
  });
}

export async function rejectBonusAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const input = decision.safeParse(Object.fromEntries(formData));
  if (!input.success) return { error: "Geçersiz istek." };
  return run(input.data.requestId, async (tx, me) => {
    await rejectBonus(tx, me, input.data.id, input.data.reason ?? "");
    return { ok: true, message: "Reddedildi" };
  });
}

const settings = z.object({
  requestId: z.uuid(),
  maxPerRequest: z.coerce.number().int(),
  maxPerStudentYear: z.coerce.number().int(),
});

export async function updateBonusSettingsAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const input = settings.safeParse(Object.fromEntries(formData));
  if (!input.success) return { error: "İki alana da tam sayı girin." };
  const { requestId, ...values } = input.data;
  return run(requestId, async (tx, me) => {
    await updateBonusSettings(tx, me, values);
    return { ok: true, message: "Kaydedildi." };
  });
}
