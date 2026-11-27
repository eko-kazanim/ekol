"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import type { ActionState } from "@/components/action-state";
import { requireUser, type CurrentUser } from "@/lib/auth/session";
import { db, type Db } from "@/lib/db";
import { DomainError } from "@/lib/errors";
import { withIdempotency } from "@/lib/idempotency";
import { applyImportBatch, createImportBatch, discardImportBatch } from "@/modules/school/student-import";

// Server actions accept 1 MB by default; a 700-student sheet is ~50 KB.
const MAX_BYTES = 1024 * 1024;
const requestId = z.uuid();

async function idempotent<T extends object>(formData: FormData, fn: (tx: Db, me: CurrentUser) => Promise<T>) {
  const me = await requireUser();
  const key = requestId.parse(formData.get("requestId"));
  return withIdempotency(db, key, me.id, (tx) => fn(tx, me));
}

export async function uploadAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Bir .xlsx dosyası seçin." };
  if (file.size > MAX_BYTES) return { error: "Dosya 1 MB'tan büyük olamaz." };
  const data = await file.arrayBuffer();

  let batchId: string;
  try {
    ({ batchId } = await idempotent(formData, async (tx, me) => ({
      batchId: await createImportBatch(tx, me, file.name, data),
    })));
  } catch (error) {
    if (error instanceof DomainError) return { error: error.message };
    throw error;
  }
  redirect(`/students/import/${batchId}`);
}

export async function applyAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const batchId = String(formData.get("id"));
  try {
    await idempotent(formData, async (tx, me) => applyImportBatch(tx, me, batchId));
  } catch (error) {
    if (error instanceof DomainError) return { error: error.message };
    throw error;
  }
  redirect("/students");
}

export async function discardAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const batchId = String(formData.get("id"));
  try {
    await idempotent(formData, async (tx, me) => {
      await discardImportBatch(tx, me, batchId);
      return { ok: true };
    });
  } catch (error) {
    if (error instanceof DomainError) return { error: error.message };
    throw error;
  }
  redirect("/students/import");
}
