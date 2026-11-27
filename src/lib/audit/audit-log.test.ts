import { eq } from "drizzle-orm";
import { expect, test } from "vitest";
import { auditLog } from "@/lib/audit/schema";
import { withRollback } from "@/test/db";

const entry = { action: "TEST", entityType: "test", entityId: "1" };

test("audit_log rejects UPDATE (append-only)", () =>
  withRollback(async (db) => {
    const [row] = await db.insert(auditLog).values(entry).returning();
    await expect(
      db.update(auditLog).set({ reason: "changed" }).where(eq(auditLog.id, row.id)),
    ).rejects.toMatchObject({ cause: { message: expect.stringContaining("append-only") } });
  }));

test("audit_log rejects DELETE (append-only)", () =>
  withRollback(async (db) => {
    const [row] = await db.insert(auditLog).values(entry).returning();
    await expect(db.delete(auditLog).where(eq(auditLog.id, row.id))).rejects.toMatchObject({
      cause: { message: expect.stringContaining("append-only") },
    });
  }));
