import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { describe, expect, test } from "vitest";
import { db } from "@/lib/db";
import { withIdempotency } from "@/lib/idempotency";
import { environmentalReference } from "@/modules/catalog/schema";
import { ecoLedger, pointLedger } from "@/modules/ledgers/schema";
import { setupDesk } from "@/test/desk";
import { productItem } from "./schema";
import { dropItem, registerItem, type NewItem } from "./service";

async function refId(versionId: string, code: string) {
  const [r] = await db
    .select({ id: environmentalReference.id })
    .from(environmentalReference)
    .where(and(eq(environmentalReference.catalogVersionId, versionId), eq(environmentalReference.referenceCode, code)));
  return r.id;
}

async function deskWithTshirt() {
  const desk = await setupDesk(db);
  const input: NewItem = {
    studentId: desk.student.id,
    category: "clothing",
    name: "Okul tişörtü",
    attributes: { size: "8 yaş" },
    referenceId: await refId(desk.versionId, "KYF-01"),
    bringPoints: 6,
    takePoints: 4,
  };
  return { ...desk, input };
}

// A Wednesday, so "this week" started on Monday.
const WEDNESDAY = new Date("2026-10-14T10:00:00+03:00");

describe("intake", () => {
  test("AC-06 five identical items are five records with five codes", async () => {
    const { staff, input } = await deskWithTshirt();
    const items = [];
    for (let i = 0; i < 5; i++) items.push(await registerItem(db, staff, input, WEDNESDAY));

    expect(new Set(items.map((i) => i.code)).size).toBe(5);
    expect(items.every((i) => i.status === "IN_CENTER" && /^U-/.test(i.code))).toBe(true);
  });

  test("AC-08 / BR-009 the bringer gets points and the full eco value; the school total counts each item once", async () => {
    const { staff, input, student, classroom, year } = await deskWithTshirt();
    const item = await registerItem(db, staff, input, WEDNESDAY);

    const [points] = await db.select().from(pointLedger).where(eq(pointLedger.itemId, item.id));
    expect(points).toMatchObject({ studentId: student.id, classroomId: classroom.id, kind: "BRING", points: 6 });

    const [eco] = await db.select().from(ecoLedger).where(eq(ecoLedger.itemId, item.id));
    expect(eco).toMatchObject({ role: "BRINGER", classroomId: classroom.id, co2Kg: "7.000", waterLiter: "2700.000" });

    const [{ total }] = await db
      .select({ total: sql<string>`sum(${ecoLedger.co2Kg})` })
      .from(ecoLedger)
      .where(and(eq(ecoLedger.academicYearId, year.id), eq(ecoLedger.role, "BRINGER")));
    expect(total).toBe("7.000");
  });

  test("FR-PT-04 / AC-21 points outside the range are rejected and nothing is written", async () => {
    const { staff, input, student } = await deskWithTshirt();
    await expect(registerItem(db, staff, { ...input, bringPoints: 11 }, WEDNESDAY)).rejects.toThrow(/5–10/);
    await expect(registerItem(db, staff, { ...input, takePoints: 2 }, WEDNESDAY)).rejects.toThrow(/3–8/);
    const rows = await db.select().from(productItem).where(eq(productItem.broughtByStudentId, student.id));
    expect(rows).toHaveLength(0);
  });

  test("a product type without a point range cannot be entered", async () => {
    const desk = await setupDesk(db);
    const input: NewItem = {
      studentId: desk.student.id,
      category: "clothing",
      name: "Bilinmeyen",
      attributes: {},
      referenceId: await refId(desk.versionId, "DIGER-KIYAFET"),
      bringPoints: 5,
      takePoints: 3,
    };
    await expect(registerItem(db, desk.staff, input, WEDNESDAY)).rejects.toThrow(/puan aralığı tanımlı değil/);
  });

  test("weekly bring quota: the 6th clothing item this week is rejected, next Monday it is allowed", async () => {
    const { staff, input } = await deskWithTshirt();
    for (let i = 0; i < 5; i++) await registerItem(db, staff, input, WEDNESDAY);
    await expect(registerItem(db, staff, input, WEDNESDAY)).rejects.toThrow(/haftalık sınır doldu/);

    const nextMonday = new Date("2026-10-19T00:00:00+03:00");
    await expect(registerItem(db, staff, input, nextMonday)).resolves.toHaveProperty("code");
  });

  test("FR-EC-04 an eco value corrected for one item is stored only on that item", async () => {
    const { staff, input } = await deskWithTshirt();
    const eco = { co2Kg: "3.5", waterLiter: "1000", energyKwh: "2", wasteKg: "0.1" };
    const item = await registerItem(db, staff, { ...input, eco }, WEDNESDAY);
    expect(item).toMatchObject({ ecoEdited: true, co2Kg: "3.500" });
  });

  test("NFR-REL-01 a repeated submit creates one item", async () => {
    const { staff, input, student } = await deskWithTshirt();
    const key = randomUUID();
    const submit = () => withIdempotency(db, key, staff.id, async (tx) => ({ code: (await registerItem(tx, staff, input, WEDNESDAY)).code }));
    const [a, b] = [await submit(), await submit()];

    expect(a.code).toBe(b.code);
    const rows = await db.select().from(productItem).where(eq(productItem.broughtByStudentId, student.id));
    expect(rows).toHaveLength(1);
  });
});

describe("ledgers and drop", () => {
  test("rule 1: point and eco ledgers reject UPDATE", async () => {
    const { staff, input } = await deskWithTshirt();
    const item = await registerItem(db, staff, input, WEDNESDAY);
    await expect(db.update(pointLedger).set({ points: 99 }).where(eq(pointLedger.itemId, item.id))).rejects.toMatchObject({
      cause: { message: expect.stringContaining("append-only") },
    });
    await expect(db.delete(ecoLedger).where(eq(ecoLedger.itemId, item.id))).rejects.toMatchObject({
      cause: { message: expect.stringContaining("append-only") },
    });
  });

  test("AC-15 a dropped item keeps the bringer's points and cannot be dropped again", async () => {
    const { staff, input } = await deskWithTshirt();
    const item = await registerItem(db, staff, input, WEDNESDAY);
    await dropItem(db, staff, item.id, "Yırtık çıktı");

    const [row] = await db.select().from(productItem).where(eq(productItem.id, item.id));
    expect(row.status).toBe("DROPPED");
    expect(await db.select().from(pointLedger).where(eq(pointLedger.itemId, item.id))).toHaveLength(1);
    await expect(dropItem(db, staff, item.id, "tekrar")).rejects.toThrow(/Merkezden çıkarıldı/);
  });
});
