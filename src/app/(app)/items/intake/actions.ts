"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import type { ActionState } from "@/components/action-state";
import { requireUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { DomainError } from "@/lib/errors";
import { withIdempotency } from "@/lib/idempotency";
import { productCategory, type ProductCategory } from "@/modules/catalog/schema";
import { matchReferences } from "@/modules/catalog/service";
import { deletePhoto, savePhoto } from "@/lib/storage";
import { processPhoto } from "@/modules/items/photo";
import { registerItem, setItemPhoto } from "@/modules/items/service";

export type ReferenceMatch = Awaited<ReturnType<typeof matchReferences>>[number];

export async function searchReferencesAction(category: ProductCategory, query: string) {
  const me = await requireUser();
  try {
    return { matches: await matchReferences(db, me, category, query) };
  } catch (error) {
    if (error instanceof DomainError) return { error: error.message, matches: [] };
    throw error;
  }
}

// Category-specific fields (FA §5.3); "unknown" values are simply left out (FR-PR-05).
const ATTRIBUTE_FIELDS: Record<ProductCategory, string[]> = {
  book: ["title", "author", "publisher", "isbn"],
  toy: ["material", "size_group", "electronic"],
  clothing: ["clothing_type", "size", "material"],
};

const eco = z.string().regex(/^\d+([.,]\d+)?$/, "Çevresel değerler sayı olmalı.").transform((v) => v.replace(",", "."));

const newItem = z.object({
  requestId: z.uuid(),
  studentId: z.uuid(),
  category: z.enum(productCategory.enumValues),
  name: z.string().trim().min(1, "Ürün adı girin."),
  referenceId: z.uuid("Bir referans seçin."),
  bringPoints: z.coerce.number().int("Puan tam sayı olmalı."),
  takePoints: z.coerce.number().int("Puan tam sayı olmalı."),
  ecoEdited: z.literal("on").optional(),
  co2Kg: eco.optional(),
  waterLiter: eco.optional(),
  energyKwh: eco.optional(),
  wasteKg: eco.optional(),
});

export type IntakeState = ActionState & { itemId?: string; code?: string };

export async function registerItemAction(_prev: IntakeState, formData: FormData): Promise<IntakeState> {
  const me = await requireUser();
  const parsed = newItem.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { requestId, ecoEdited, co2Kg, waterLiter, energyKwh, wasteKg, ...input } = parsed.data;

  const attributes = Object.fromEntries(
    ATTRIBUTE_FIELDS[input.category]
      .map((f) => [f, String(formData.get(`attr_${f}`) ?? "").trim()] as const)
      .filter(([, v]) => v !== "" && v !== "unknown"),
  );
  const ecoOverride =
    ecoEdited && co2Kg && waterLiter && energyKwh && wasteKg ? { co2Kg, waterLiter, energyKwh, wasteKg } : undefined;

  const upload = formData.get("photo");
  try {
    // Decode and strip before the transaction; store only if the intake actually runs, so a
    // replayed request does not leave a second file behind.
    const photo = upload instanceof File && upload.size > 0 ? await processPhoto(await upload.arrayBuffer()) : null;
    const result = await withIdempotency(db, requestId, me.id, async (tx) => {
      const photoKey = photo ? await savePhoto(photo) : undefined;
      const item = await registerItem(tx, me, { ...input, attributes, eco: ecoOverride, photoKey });
      return { ok: true, message: `${item.code} kaydedildi.`, itemId: item.id, code: item.code };
    });
    refresh();
    return result;
  } catch (error) {
    if (error instanceof DomainError) return { error: error.message };
    throw error;
  }
}

const photoInput = z.object({ requestId: z.uuid(), id: z.uuid() });

// Add or replace an item's photo from the inventory (FR-PR-04).
export async function setPhotoAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const me = await requireUser();
  const input = photoInput.safeParse(Object.fromEntries(formData));
  const upload = formData.get("photo");
  if (!input.success || !(upload instanceof File) || upload.size === 0) return { error: "Bir fotoğraf seçin." };
  try {
    const photo = await processPhoto(await upload.arrayBuffer());
    const result = await withIdempotency(db, input.data.requestId, me.id, async (tx) => {
      const replaced = await setItemPhoto(tx, me, input.data.id, await savePhoto(photo));
      return { ok: true, replaced };
    });
    if (result.replaced) await deletePhoto(result.replaced);
    refresh();
    return { ok: true, message: "Fotoğraf kaydedildi." };
  } catch (error) {
    if (error instanceof DomainError) return { error: error.message };
    throw error;
  }
}
