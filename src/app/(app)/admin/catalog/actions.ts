"use server";

import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { z } from "zod";
import type { ActionState } from "@/components/action-state";
import { requireUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { DomainError } from "@/lib/errors";
import { withIdempotency } from "@/lib/idempotency";
import { activateCatalog, createCatalogDraft, setPointRange } from "@/modules/catalog/service";

const MAX_BYTES = 1024 * 1024;
const requestId = z.uuid();

export type UploadState = ActionState & { errors?: { line: number; message: string }[] };

export async function uploadCatalogAction(_prev: UploadState, formData: FormData): Promise<UploadState> {
  const me = await requireUser();
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Bir .xlsx dosyası seçin." };
  if (file.size > MAX_BYTES) return { error: "Dosya 1 MB'tan büyük olamaz." };
  const data = await file.arrayBuffer();
  const key = requestId.parse(formData.get("requestId"));

  let result: { versionId?: string; errors?: { line: number; message: string }[] };
  try {
    result = await withIdempotency(db, key, me.id, (tx) => createCatalogDraft(tx, me, file.name, data));
  } catch (error) {
    if (error instanceof DomainError) return { error: error.message };
    throw error;
  }
  if (result.errors) return { error: "Dosyada hatalar var; aktif katalog değişmedi.", errors: result.errors };
  redirect(`/admin/catalog/${result.versionId}`);
}

export async function activateCatalogAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const me = await requireUser();
  const key = requestId.parse(formData.get("requestId"));
  const versionId = String(formData.get("id"));
  try {
    await withIdempotency(db, key, me.id, async (tx) => {
      await activateCatalog(tx, me, versionId);
      return { ok: true };
    });
  } catch (error) {
    if (error instanceof DomainError) return { error: error.message };
    throw error;
  }
  redirect("/admin/point-ranges");
}

const range = z.object({
  referenceCode: z.string().min(1),
  bringMin: z.coerce.number().int(),
  bringMax: z.coerce.number().int(),
  takeMin: z.coerce.number().int(),
  takeMax: z.coerce.number().int(),
});

export async function setPointRangeAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const me = await requireUser();
  const key = requestId.parse(formData.get("requestId"));
  const input = range.safeParse(Object.fromEntries(formData));
  if (!input.success) return { error: "Dört puan alanına da tam sayı girin." };
  const { referenceCode, ...values } = input.data;
  try {
    const result = await withIdempotency(db, key, me.id, async (tx) => {
      await setPointRange(tx, me, referenceCode, values);
      return { ok: true, message: "Kaydedildi" };
    });
    refresh();
    return result;
  } catch (error) {
    if (error instanceof DomainError) return { error: error.message };
    throw error;
  }
}
