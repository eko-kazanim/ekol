import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import type { Db } from "../db";
import { storedPhoto } from "./schema";

// Photos are never served publicly; routes read them after an authorization check (AD-16).
// Taking a Db lets callers store or remove a photo inside the same transaction as the item change.

export async function savePhoto(db: Db, data: Buffer): Promise<string> {
  const key = `${randomUUID()}.jpg`;
  await db.insert(storedPhoto).values({ key, data });
  return key;
}

export async function readPhoto(db: Db, key: string): Promise<Buffer | null> {
  const [row] = await db.select({ data: storedPhoto.data }).from(storedPhoto).where(eq(storedPhoto.key, key));
  return row?.data ?? null;
}

export async function deletePhoto(db: Db, key: string): Promise<void> {
  await db.delete(storedPhoto).where(eq(storedPhoto.key, key));
}
