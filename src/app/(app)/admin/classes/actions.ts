"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import type { ActionState } from "@/components/action-state";
import { requireUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { DomainError } from "@/lib/errors";
import { withIdempotency } from "@/lib/idempotency";
import { setClassTeacher } from "@/modules/school/classes";

const input = z.object({ requestId: z.uuid(), id: z.uuid(), teacherUserId: z.string() });

export async function setClassTeacherAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const me = await requireUser();
  const parsed = input.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Geçersiz istek." };
  const { requestId, id, teacherUserId } = parsed.data;
  try {
    const result = await withIdempotency(db, requestId, me.id, async (tx) => {
      await setClassTeacher(tx, me, id, teacherUserId || null);
      return { ok: true, message: "Kaydedildi" };
    });
    refresh();
    return result;
  } catch (error) {
    if (error instanceof DomainError) return { error: error.message };
    throw error;
  }
}
