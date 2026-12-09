import { eq } from "drizzle-orm";
import type { Db } from "@/lib/db";
import type { Actor } from "@/lib/policy";
import { userTour } from "./schema";
import type { TourKey } from "./tours";

export async function seenTours(db: Db, actor: Actor): Promise<string[]> {
  const rows = await db.select({ key: userTour.tourKey }).from(userTour).where(eq(userTour.userId, actor.id));
  return rows.map((r) => r.key);
}

// Repeating it is harmless, so it needs no request id (AGENTS.md rule 3 covers records a repeat would duplicate).
export async function markTourSeen(db: Db, actor: Actor, key: TourKey) {
  await db.insert(userTour).values({ userId: actor.id, tourKey: key }).onConflictDoNothing();
}
