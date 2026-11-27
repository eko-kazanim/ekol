import type { Db } from "../db";
import { auditLog } from "./schema";

type AuditEntry = typeof auditLog.$inferInsert;

export async function writeAudit(db: Db, entry: AuditEntry): Promise<void> {
  await db.insert(auditLog).values(entry);
}
