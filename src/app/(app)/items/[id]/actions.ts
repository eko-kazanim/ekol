"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import type { ActionState } from "@/components/action-state";
import { requireUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { DomainError } from "@/lib/errors";
import { withIdempotency } from "@/lib/idempotency";
import type { ItemState } from "@/modules/items/schema";
import { correctItem, requestCorrection } from "@/modules/items/corrections";
import { getEnrolledStudent } from "@/modules/school/students";

const form = z.object({
  requestId: z.uuid(),
  itemId: z.uuid(),
  yearId: z.uuid(),
  mode: z.enum(["direct", "request"]),
  name: z.string(),
  bringer: z.string().trim().min(1, "Getiren öğrencinin okul numarasını girin."),
  receiver: z.string().trim().optional(),
  undo: z.literal("on").optional(),
  bringPoints: z.coerce.number().int("Puan tam sayı olmalı."),
  takePoints: z.coerce.number().int("Puan tam sayı olmalı."),
  co2Kg: z.string().trim(),
  waterLiter: z.string().trim(),
  energyKwh: z.string().trim(),
  wasteKg: z.string().trim(),
  reason: z.string().trim().min(3, "Gerekçe girin."),
});

export async function correctItemAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const me = await requireUser();
  const input = form.safeParse(Object.fromEntries(formData));
  if (!input.success) return { error: input.error.issues[0].message };
  const { requestId, itemId, yearId, mode, bringer, receiver, undo, reason, ...fields } = input.data;
  try {
    const result = await withIdempotency(db, requestId, me.id, async (tx) => {
      const student = async (schoolNumber: string) => {
        const found = await getEnrolledStudent(tx, me, yearId, { schoolNumber });
        if (!found) throw new DomainError(`${schoolNumber} numaralı öğrenci bu eğitim yılında kayıtlı değil.`);
        return found.id;
      };
      const proposal: Partial<ItemState> = { ...fields, broughtByStudentId: await student(bringer) };
      if (undo) proposal.status = "IN_CENTER";
      else if (receiver) proposal.receivedByStudentId = await student(receiver);

      if (mode === "direct") {
        await correctItem(tx, me, itemId, proposal, reason);
        return { ok: true, message: "Ürün düzeltildi." };
      }
      await requestCorrection(tx, me, itemId, proposal, reason);
      return { ok: true, message: "Düzeltme talebi yöneticilere gönderildi." };
    });
    refresh();
    return result;
  } catch (error) {
    if (error instanceof DomainError) return { error: error.message };
    throw error;
  }
}
