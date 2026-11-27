"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import type { ActionState } from "@/components/action-state";
import { requireUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { DomainError } from "@/lib/errors";
import { withIdempotency } from "@/lib/idempotency";
import { deliverItem } from "@/modules/items/delivery";

const delivery = z.object({
  requestId: z.uuid(),
  itemId: z.uuid(),
  studentId: z.uuid(),
  exceptionReason: z.string().optional(),
});

export async function deliverAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const me = await requireUser();
  const input = delivery.safeParse(Object.fromEntries(formData));
  if (!input.success) return { error: "Geçersiz istek. Sayfayı yenileyin." };
  const { requestId, ...rest } = input.data;

  let code: string;
  try {
    ({ code } = await withIdempotency(db, requestId, me.id, (tx) => deliverItem(tx, me, rest)));
  } catch (error) {
    if (error instanceof DomainError) return { error: error.message };
    throw error;
  }
  // Only the item code and an opaque id travel in the URL, never the student's name.
  redirect(`/items/delivery?done=${code}&last=${rest.studentId}`);
}
