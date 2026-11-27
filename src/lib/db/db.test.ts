import { sql } from "drizzle-orm";
import { afterAll, expect, test } from "vitest";
import { db, pool } from "./index";

afterAll(() => pool.end());

test("connects to PostgreSQL 18", async () => {
  const result = await db.execute<{ server_version_num: string }>(
    sql`show server_version_num`,
  );
  expect(Number(result.rows[0].server_version_num)).toBeGreaterThanOrEqual(180000);
});
