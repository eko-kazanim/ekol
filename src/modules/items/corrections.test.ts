import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { describe, expect, test } from "vitest";
import { auditLog } from "@/lib/audit/schema";
import { generateCode } from "@/lib/codes";
import { db } from "@/lib/db";
import { withIdempotency } from "@/lib/idempotency";
import { environmentalReference } from "@/modules/catalog/schema";
import { ecoLedger, pointLedger } from "@/modules/ledgers/schema";
import { enrollment, student } from "@/modules/school/schema";
import { freshOpenYear, insertActor } from "@/test/db";
import { setupDesk } from "@/test/desk";
import { approveCorrection, correctItem, rejectCorrection, requestCorrection } from "./corrections";
import { deliverItem } from "./delivery";
import { correctionRequest, productItem } from "./schema";
import { registerItem } from "./service";

async function correctionDesk() {
  const desk = await setupDesk(db);
  const enrolled = async (firstName: string) => {
    const [st] = await db
      .insert(student)
      .values({ schoolId: desk.student.schoolId, schoolNumber: randomUUID().slice(0, 8), firstName, lastName: "Test", cardCode: generateCode("O") })
      .returning();
    await db.insert(enrollment).values({ studentId: st.id, academicYearId: desk.year.id, classroomId: desk.classroom.id });
    return st;
  };
  const other = await enrolled("Ayşe");
  const receiver = await enrolled("Can");
  const [ref] = await db
    .select({ id: environmentalReference.id })
    .from(environmentalReference)
    .where(and(eq(environmentalReference.catalogVersionId, desk.versionId), eq(environmentalReference.referenceCode, "KYF-01")));
  const bring = () =>
    registerItem(db, desk.staff, {
      studentId: desk.student.id,
      category: "clothing",
      name: "Tişört",
      attributes: {},
      referenceId: ref.id,
      bringPoints: 6,
      takePoints: 4,
    });
  const approver = await insertActor(db, "OAB_ADMIN");
  return { ...desk, other, receiver, bring, approver };
}

async function points(studentId: string, itemId: string) {
  const [{ total }] = await db
    .select({ total: sql<number>`coalesce(sum(${pointLedger.points}), 0)::int` })
    .from(pointLedger)
    .where(and(eq(pointLedger.studentId, studentId), eq(pointLedger.itemId, itemId)));
  return total;
}

async function eco(itemId: string, role: "BRINGER" | "RECEIVER", studentId?: string) {
  const [{ total }] = await db
    .select({ total: sql<string>`coalesce(sum(${ecoLedger.co2Kg}), 0)::numeric(12,3)::text` })
    .from(ecoLedger)
    .where(and(eq(ecoLedger.itemId, itemId), eq(ecoLedger.role, role), studentId ? eq(ecoLedger.studentId, studentId) : undefined));
  return total;
}

describe("corrections", () => {
  test("FA 6.1 the creator corrects directly while the item is in the centre; after delivery only a request is possible", async () => {
    const { staff, receiver, bring } = await correctionDesk();
    const item = await bring();
    await correctItem(db, staff, item.id, { name: "Mavi tişört" }, "yazım hatası");
    const [row] = await db.select().from(productItem).where(eq(productItem.id, item.id));
    expect(row.name).toBe("Mavi tişört");

    await deliverItem(db, staff, { itemId: item.id, studentId: receiver.id });
    await expect(correctItem(db, staff, item.id, { name: "Kırmızı tişört" }, "renk")).rejects.toThrow("yetkiniz yok");
    await requestCorrection(db, staff, item.id, { name: "Kırmızı tişört" }, "renk");
    const [req] = await db.select().from(correctionRequest).where(eq(correctionRequest.itemId, item.id));
    expect(req.status).toBe("PENDING");
  });

  test("FA 6.1 another staff member cannot correct directly", async () => {
    const { bring } = await correctionDesk();
    const item = await bring();
    const stranger = await insertActor(db, "TEACHER");
    await expect(correctItem(db, stranger, item.id, { name: "X" }, "deneme")).rejects.toThrow("yetkiniz yok");
  });

  test("BR-009 changing the bringer moves points and eco; the school total stays the same", async () => {
    const { staff, student: bringer, other, bring } = await correctionDesk();
    const item = await bring();
    await correctItem(db, staff, item.id, { broughtByStudentId: other.id }, "yanlış öğrenci");

    expect(await points(bringer.id, item.id)).toBe(0);
    expect(await points(other.id, item.id)).toBe(6);
    expect(await eco(item.id, "BRINGER", bringer.id)).toBe("0.000");
    expect(await eco(item.id, "BRINGER", other.id)).toBe("7.000");
    expect(await eco(item.id, "BRINGER")).toBe("7.000");
  });

  test("AC-14 approval writes the deltas and an audit row; undoing a delivery lets the item be delivered again", async () => {
    const { staff, admin, receiver, other, bring } = await correctionDesk();
    const item = await bring();
    await deliverItem(db, staff, { itemId: item.id, studentId: receiver.id });
    await requestCorrection(db, staff, item.id, { status: "IN_CENTER" }, "yanlış teslim");
    const [req] = await db.select().from(correctionRequest).where(eq(correctionRequest.itemId, item.id));

    await approveCorrection(db, admin, req.id);

    expect(await points(receiver.id, item.id)).toBe(0);
    expect(await eco(item.id, "RECEIVER")).toBe("0.000");
    const [row] = await db.select().from(productItem).where(eq(productItem.id, item.id));
    expect(row).toMatchObject({ status: "IN_CENTER", receivedByStudentId: null });
    const audits = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.entityId, item.id), eq(auditLog.action, "correction.apply")));
    expect(audits).toHaveLength(1);
    expect(audits[0].reason).toBe("yanlış teslim");

    await deliverItem(db, staff, { itemId: item.id, studentId: other.id });
    expect(await points(other.id, item.id)).toBe(4);
  });

  test("FA 6.1 the requester cannot decide their own request; rejecting needs a reason and changes nothing", async () => {
    const { admin, approver, bring } = await correctionDesk();
    const item = await bring();
    await requestCorrection(db, admin, item.id, { bringPoints: 8 }, "puan");
    const [req] = await db.select().from(correctionRequest).where(eq(correctionRequest.itemId, item.id));

    await expect(approveCorrection(db, admin, req.id)).rejects.toThrow();
    await expect(rejectCorrection(db, approver, req.id, " ")).rejects.toThrow();
    await rejectCorrection(db, approver, req.id, "puan doğru");
    expect(await points(item.broughtByStudentId, item.id)).toBe(6);
  });

  test("FA 6.1 approval is refused when the item changed after the request", async () => {
    const { staff, admin, bring } = await correctionDesk();
    const item = await bring();
    await requestCorrection(db, staff, item.id, { bringPoints: 8 }, "puan");
    await correctItem(db, admin, item.id, { name: "Değişti" }, "isim");
    const [req] = await db.select().from(correctionRequest).where(eq(correctionRequest.itemId, item.id));
    await expect(approveCorrection(db, admin, req.id)).rejects.toThrow();
    expect(await points(item.broughtByStudentId, item.id)).toBe(6);
  });

  test("FA 6.1 points outside the product range are rejected", async () => {
    const { staff, bring } = await correctionDesk();
    const item = await bring();
    await expect(correctItem(db, staff, item.id, { bringPoints: 11 }, "puan")).rejects.toThrow("5–10");
  });

  test("AC-16 an item from a closed year cannot be corrected", async () => {
    const { staff, bring } = await correctionDesk();
    const item = await bring();
    await freshOpenYear(db);
    await expect(correctItem(db, staff, item.id, { name: "X" }, "deneme")).rejects.toThrow("kapanmış");
  });

  test("NFR-REL-01 a repeated request id does not apply a correction twice", async () => {
    const { staff, other, bring } = await correctionDesk();
    const item = await bring();
    const requestId = randomUUID();
    const run = () =>
      withIdempotency(db, requestId, staff.id, async (tx) => {
        await correctItem(tx, staff, item.id, { broughtByStudentId: other.id, bringPoints: 9 }, "yanlış öğrenci");
        return { ok: true };
      });
    await run();
    await run();
    expect(await points(other.id, item.id)).toBe(9);
  });
});
