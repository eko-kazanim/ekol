import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

// Files live on a persistent volume in production (AD-16) and are part of the backup (NFR-BK-03).
// They are never served publicly; routes read them after an authorization check.
// The ignore comment keeps Turbopack from tracing the whole project into the server bundle:
// this directory is runtime data on a volume, not code.
const root = () => path.resolve(/*turbopackIgnore: true*/ process.env.STORAGE_DIR || "storage");
const photoPath = (key: string) => path.join(root(), "photos", key);

// Keys are generated here, so anything else is a tampered value (and a path traversal attempt).
const KEY_PATTERN = /^[0-9a-f-]{36}\.jpg$/;

export async function savePhoto(data: Buffer): Promise<string> {
  const key = `${randomUUID()}.jpg`;
  await mkdir(path.dirname(photoPath(key)), { recursive: true });
  await writeFile(photoPath(key), data);
  return key;
}

export async function readPhoto(key: string): Promise<Buffer | null> {
  if (!KEY_PATTERN.test(key)) return null;
  return readFile(photoPath(key)).catch(() => null);
}

export async function deletePhoto(key: string): Promise<void> {
  if (KEY_PATTERN.test(key)) await rm(photoPath(key), { force: true });
}
