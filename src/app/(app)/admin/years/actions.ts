"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import type { ActionState } from "@/components/action-state";
import { requireUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { DomainError } from "@/lib/errors";
import { withIdempotency } from "@/lib/idempotency";
import { createYear } from "@/modules/school/years";

const newYear = z.object({
  requestId: z.uuid(),
  name: z.string().trim().min(4, "Yıl adı girin, örn. 2026-2027."),
  startsOn: z.iso.date("Başlangıç tarihi girin."),
  endsOn: z.iso.date("Bitiş tarihi girin."),
});

export async function createYearAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const me = await requireUser();
  const input = newYear.safeParse(Object.fromEntries(formData));
  if (!input.success) return { error: input.error.issues[0].message };
  const { requestId, ...year } = input.data;
  try {
    const result = await withIdempotency(db, requestId, me.id, async (tx) => {
      const row = await createYear(tx, me, year);
      return { ok: true, message: `${row.name} eğitim yılı açıldı.` };
    });
    refresh();
    return result;
  } catch (error) {
    if (error instanceof DomainError) return { error: error.message };
    throw error;
  }
}
