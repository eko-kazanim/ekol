import { eq } from "drizzle-orm";
import type { Db } from "../db";
import { idempotencyKey } from "./schema";

/**
 * Runs fn once per request id (AGENTS.md rule 3, NFR-REL-01).
 * The key row is inserted first inside the transaction, so a concurrent retry waits on the
 * unique key and then reads the stored result instead of running fn again.
 * If fn throws, the transaction rolls back and the key is free for a real retry.
 */
export async function withIdempotency<T extends object>(
  db: Db,
  key: string,
  actorUserId: string,
  fn: (tx: Db) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    const inserted = await tx
      .insert(idempotencyKey)
      .values({ key, actorUserId, result: {} })
      .onConflictDoNothing()
      .returning({ key: idempotencyKey.key });

    if (inserted.length === 0) {
      const [row] = await tx.select().from(idempotencyKey).where(eq(idempotencyKey.key, key));
      return row.result as T;
    }

    const result = await fn(tx);
    await tx.update(idempotencyKey).set({ result }).where(eq(idempotencyKey.key, key));
    return result;
  });
}
