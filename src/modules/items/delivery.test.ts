import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { describe, expect, test } from "vitest";
import { generateCode } from "@/lib/codes";
import { db } from "@/lib/db";
import { withIdempotency } from "@/lib/idempotency";
import { environmentalReference } from "@/modules/catalog/schema";
import { ecoLedger, pointLedger } from "@/modules/ledgers/schema";
import { enrollment, student } from "@/modules/school/schema";
import { insertActor } from "@/test/db";
import { setupDesk } from "@/test/desk";
import { deliverItem, grantQuotaException } from "./delivery";
import { productItem } from "./schema";
import { dropItem, registerItem } from "./service";

// A Wednesday; the week started on Monday 12 October 2026.
const WEDNESDAY = new Date("2026-10-14T10:00:00+03:00");
const NEXT_MONDAY = new Date("2026-10-19T00:00:00+03:00");

/** A desk with a bringer, a second enrolled student who takes, and a helper to register t-shirts. */
async function deliveryDesk() {
  const desk = await setupDesk(db);
  const [receiver] = await db
    .insert(student)
    .values({
      schoolId: desk.student.schoolId,
      schoolNumber: randomUUID().slice(0, 8),
      firstName: "Can",
      lastName: "Er",
      cardCode: generateCode("O"),
    })
    .returning();
  await db.insert(enrollment).values({ studentId: receiver.id, academicYearId: desk.year.id, classroomId: desk.classroom.id });
  const [ref] = await db
    .select({ id: environmentalReference.id })
    .from(environmentalReference)
    .where(and(eq(environmentalReference.catalogVersionId, desk.versionId), eq(environmentalReference.referenceCode, "KYF-01")));

  const bring = () =>
    registerItem(
      db,
      desk.staff,
      { studentId: desk.student.id, category: "clothing", name: "Tişört", attributes: {}, referenceId: ref.id, bringPoints: 6, takePoints: 4 },
      WEDNESDAY,
    );
  return { ...desk, receiver, bring };
}

describe("delivery", () => {
  test("AC-09 the item is delivered; the receiver gets take points and the full eco value; the school total does not grow", async () => {
    const { staff, receiver, year, classroom, bring } = await deliveryDesk();
    const item = await bring();
    const schoolTotal = async () => {
      const [{ total }] = await db
        .select({ total: sql<string>`coalesce(sum(${ecoLedger.co2Kg}), 0)` })
        .from(ecoLedger)
        .where(and(eq(ecoLedger.academicYearId, year.id), eq(ecoLedger.role, "BRINGER")));
      return total;
    };
    const before = await schoolTotal();

    await deliverItem(db, staff, { itemId: item.id, studentId: receiver.id }, WEDNESDAY);

    const [row] = await db.select().from(productItem).where(eq(productItem.id, item.id));
    expect(row.status).toBe("DELIVERED");
    const [take] = await db
      .select()
      .from(pointLedger)
      .where(and(eq(pointLedger.itemId, item.id), eq(pointLedger.kind, "TAKE")));
    expect(take).toMatchObject({ studentId: receiver.id, classroomId: classroom.id, points: 4 });
    const [eco] = await db
      .select()
      .from(ecoLedger)
      .where(and(eq(ecoLedger.itemId, item.id), eq(ecoLedger.role, "RECEIVER")));
    expect(eco).toMatchObject({ studentId: receiver.id, co2Kg: "7.000" });
    expect(await schoolTotal()).toBe(before);
  });

  test("AC-23 / FR-DL-06 a delivered or dropped item cannot be delivered", async () => {
    const { staff, receiver, bring } = await deliveryDesk();
    const delivered = await bring();
    await deliverItem(db, staff, { itemId: delivered.id, studentId: receiver.id }, WEDNESDAY);
    await expect(deliverItem(db, staff, { itemId: delivered.id, studentId: receiver.id }, WEDNESDAY)).rejects.toThrow(
      /Öğrenciye verildi/,
    );

    const dropped = await bring();
    await dropItem(db, staff, dropped.id, "Kayıp");
    await expect(deliverItem(db, staff, { itemId: dropped.id, studentId: receiver.id }, WEDNESDAY)).rejects.toThrow(
      /Merkezden çıkarıldı/,
    );
  });

  test("the student who brought an item cannot take it", async () => {
    const { staff, student: bringer, bring } = await deliveryDesk();
    const item = await bring();
    await expect(deliverItem(db, staff, { itemId: item.id, studentId: bringer.id }, WEDNESDAY)).rejects.toThrow(
      /kendisi alamaz/,
    );
  });

  test("a student not enrolled this year cannot take", async () => {
    const { staff, bring, student: bringer } = await deliveryDesk();
    const item = await bring();
    const [outsider] = await db
      .insert(student)
      .values({ schoolId: bringer.schoolId, schoolNumber: randomUUID().slice(0, 8), firstName: "X", lastName: "Y", cardCode: generateCode("O") })
      .returning();
    await expect(deliverItem(db, staff, { itemId: item.id, studentId: outsider.id }, WEDNESDAY)).rejects.toThrow(/kayıtlı değil/);
  });
});

describe("AC-10 weekly take quota", () => {
  test("the 4th clothing item this week is blocked; next Monday it is allowed", async () => {
    const { staff, receiver, bring } = await deliveryDesk();
    for (let i = 0; i < 3; i++) await deliverItem(db, staff, { itemId: (await bring()).id, studentId: receiver.id }, WEDNESDAY);

    const fourth = await bring();
    await expect(deliverItem(db, staff, { itemId: fourth.id, studentId: receiver.id }, WEDNESDAY)).rejects.toThrow(
      /haftalık sınır doldu/,
    );
    await expect(deliverItem(db, staff, { itemId: fourth.id, studentId: receiver.id }, NEXT_MONDAY)).resolves.toHaveProperty("code");
  });

  test("FR-DL-05 a pre-granted exception allows exactly one more", async () => {
    const { staff, admin, receiver, bring } = await deliveryDesk();
    for (let i = 0; i < 3; i++) await deliverItem(db, staff, { itemId: (await bring()).id, studentId: receiver.id }, WEDNESDAY);
    await grantQuotaException(db, admin, { studentId: receiver.id, category: "clothing", reason: "Kardeşi için" });

    await expect(deliverItem(db, staff, { itemId: (await bring()).id, studentId: receiver.id }, WEDNESDAY)).resolves.toHaveProperty("code");
    await expect(deliverItem(db, staff, { itemId: (await bring()).id, studentId: receiver.id }, WEDNESDAY)).rejects.toThrow(
      /haftalık sınır doldu/,
    );
  });

  test("a manager can override at the desk with a reason; a parent cannot", async () => {
    const { staff, admin, receiver, bring } = await deliveryDesk();
    for (let i = 0; i < 3; i++) await deliverItem(db, staff, { itemId: (await bring()).id, studentId: receiver.id }, WEDNESDAY);
    const item = await bring();

    await expect(
      deliverItem(db, staff, { itemId: item.id, studentId: receiver.id, exceptionReason: "lütfen" }, WEDNESDAY),
    ).rejects.toThrow(/yetkiniz yok/);
    await expect(
      deliverItem(db, admin, { itemId: item.id, studentId: receiver.id, exceptionReason: "Mont ihtiyacı" }, WEDNESDAY),
    ).resolves.toHaveProperty("code");
  });

  test("a parent cannot grant an exception", async () => {
    const { receiver } = await deliveryDesk();
    const parent = await insertActor(db, "PARENT");
    await expect(grantQuotaException(db, parent, { studentId: receiver.id, category: "book", reason: "x" })).rejects.toThrow(
      /yetkiniz yok/,
    );
  });
});

describe("concurrency and retries", () => {
  test("two desks delivering the same item at once: exactly one succeeds", async () => {
    const desk = await deliveryDesk();
    const item = await desk.bring();
    const [third] = await db
      .insert(student)
      .values({ schoolId: desk.receiver.schoolId, schoolNumber: randomUUID().slice(0, 8), firstName: "Ece", lastName: "Su", cardCode: generateCode("O") })
      .returning();
    await db.insert(enrollment).values({ studentId: third.id, academicYearId: desk.year.id, classroomId: desk.classroom.id });

    const results = await Promise.allSettled([
      deliverItem(db, desk.staff, { itemId: item.id, studentId: desk.receiver.id }, WEDNESDAY),
      deliverItem(db, desk.staff, { itemId: item.id, studentId: third.id }, WEDNESDAY),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const takes = await db
      .select()
      .from(pointLedger)
      .where(and(eq(pointLedger.itemId, item.id), eq(pointLedger.kind, "TAKE")));
    expect(takes).toHaveLength(1);
  });

  test("NFR-REL-01 a repeated delivery request delivers once", async () => {
    const { staff, receiver, bring } = await deliveryDesk();
    const item = await bring();
    const key = randomUUID();
    const submit = () => withIdempotency(db, key, staff.id, (tx) => deliverItem(tx, staff, { itemId: item.id, studentId: receiver.id }, WEDNESDAY));

    expect(await submit()).toEqual(await submit());
  });
});
