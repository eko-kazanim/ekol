import { randomUUID } from "node:crypto";
import { expect, test } from "vitest";
import { user } from "@/lib/auth/schema";
import { db } from "@/lib/db";
import { withIdempotency } from "./index";

test("NFR-REL-01 a repeated request id returns the first result without running again", async () => {
  const actorId = randomUUID();
  await db.insert(user).values({ id: actorId, name: "x", email: `${actorId}@test.local`, role: "PARENT" });
  const key = randomUUID();
  let runs = 0;
  const fn = async () => ({ run: ++runs });

  const first = await withIdempotency(db, key, actorId, fn);
  const second = await withIdempotency(db, key, actorId, fn);

  expect(first).toEqual({ run: 1 });
  expect(second).toEqual({ run: 1 });
  expect(runs).toBe(1);
});

test("a failed attempt does not consume the request id", async () => {
  const actorId = randomUUID();
  await db.insert(user).values({ id: actorId, name: "x", email: `${actorId}@test.local`, role: "PARENT" });
  const key = randomUUID();

  await expect(
    withIdempotency(db, key, actorId, async () => {
      throw new Error("boom");
    }),
  ).rejects.toThrow("boom");
  await expect(withIdempotency(db, key, actorId, async () => ({ ok: true }))).resolves.toEqual({ ok: true });
});
