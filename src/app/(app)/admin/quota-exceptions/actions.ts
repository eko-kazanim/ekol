"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import type { ActionState } from "@/components/action-state";
import { requireUser } from "@/lib/auth/session";
import { parseCode } from "@/lib/codes";
import { db } from "@/lib/db";
import { DomainError } from "@/lib/errors";
import { withIdempotency } from "@/lib/idempotency";
import { productCategory } from "@/modules/catalog/schema";
import { grantQuotaException } from "@/modules/items/delivery";
import { getEnrolledStudent } from "@/modules/school/students";
import { getOpenYear } from "@/modules/school/years";

const input = z.object({
  requestId: z.uuid(),
  student: z.string().trim().min(1, "Kart kodu veya okul numarası girin."),
  category: z.enum(productCategory.enumValues),
  reason: z.string().trim().min(3, "Gerekçe girin."),
});

export async function grantExceptionAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const me = await requireUser();
  const parsed = input.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { requestId, student, category, reason } = parsed.data;

  try {
    const year = await getOpenYear(db);
    if (!year) return { error: "Açık eğitim yılı yok." };
    const cardCode = parseCode(student, "O");
    const st = await getEnrolledStudent(db, me, year.id, cardCode ? { cardCode } : { schoolNumber: student });
    if (!st) return { error: "Bu kart kodu veya okul numarasıyla kayıtlı öğrenci yok." };

    const result = await withIdempotency(db, requestId, me.id, async (tx) => {
      await grantQuotaException(tx, me, { studentId: st.id, category, reason });
      return { ok: true, message: `${st.firstName} ${st.lastName} için istisna tanımlandı.` };
    });
    refresh();
    return result;
  } catch (error) {
    if (error instanceof DomainError) return { error: error.message };
    throw error;
  }
}
