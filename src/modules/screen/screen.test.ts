import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { describe, expect, test } from "vitest";
import { generateCode } from "@/lib/codes";
import { db } from "@/lib/db";
import { environmentalReference } from "@/modules/catalog/schema";
import { deliverItem } from "@/modules/items/delivery";
import { registerItem } from "@/modules/items/service";
import { classroom, enrollment, student } from "@/modules/school/schema";
import { insertActor } from "@/test/db";
import { setupDesk } from "@/test/desk";
import { maskInitials, maskNumber } from "./mask";
import { displayDevice } from "./schema";
import { classScreenData, createDevice, resolveDevice, revokeDevice, schoolScreenData, setNameMode } from "./service";

describe("masking", () => {
  test("first two letters of each name part, Turkish letters kept whole", () => {
    expect(maskInitials("Ayşe", "Yılmaz")).toBe("Ay. Yı.");
    expect(maskInitials("İrem Nur", "Öz")).toBe("İr. Nu. Öz.");
    expect(maskInitials("A", "Şen")).toBe("A. Şe.");
  });

  test("number format is stable and never contains the name", () => {
    expect(maskNumber("630")).toBe(maskNumber("630"));
    expect(maskNumber("630")).toMatch(/^EKO630[A-Z]$/);
    expect(maskNumber("630")).not.toBe(maskNumber("631"));
  });
});

/** A desk plus a uniquely named student in another class, so leaks are easy to detect. */
async function screenDesk() {
  const desk = await setupDesk(db);
  const marker = `Zümrüt${randomUUID().slice(0, 6)}`;
  const [otherClass] = await db.insert(classroom).values({ academicYearId: desk.year.id, code: "4-C", teacherName: "X" }).returning();
  const [other] = await db
    .insert(student)
    .values({ schoolId: desk.student.schoolId, schoolNumber: `9${Date.now() % 100000}`, firstName: marker, lastName: "Gizlisoy", cardCode: generateCode("O") })
    .returning();
  await db.insert(enrollment).values({ studentId: other.id, academicYearId: desk.year.id, classroomId: otherClass.id });
  return { ...desk, marker, other, otherClass };
}

describe("device links (AD-20)", () => {
  test("a valid link resolves and records last seen; a wrong or revoked link does not", async () => {
    const { admin } = await screenDesk();
    const { device, token } = await createDevice(db, admin, { name: "Merkez TV" });

    expect((await resolveDevice(db, token))?.id).toBe(device.id);
    const [row] = await db.select().from(displayDevice).where(eq(displayDevice.id, device.id));
    expect(row.lastSeenAt).not.toBeNull();
    expect(row.tokenHash).not.toContain(token);

    expect(await resolveDevice(db, `${token}x`)).toBeNull();
    await revokeDevice(db, admin, device.id);
    expect(await resolveDevice(db, token)).toBeNull();
  });

  test("a parent or teacher cannot create a screen", async () => {
    await screenDesk();
    for (const role of ["PARENT", "TEACHER"] as const) {
      const actor = await insertActor(db, role);
      await expect(createDevice(db, actor, { name: "x" })).rejects.toThrow(/yetkiniz yok/);
    }
  });
});

describe("screen data", () => {
  test("the school screen never contains a full name or school number, in either name mode", async () => {
    const { admin, marker, other } = await screenDesk();
    for (const mode of ["INITIALS", "NUMBER"] as const) {
      await setNameMode(db, admin, mode);
      const json = JSON.stringify(await schoolScreenData(db));
      expect(json).not.toContain(marker);
      expect(json).not.toContain("Gizlisoy");
      if (mode === "INITIALS") expect(json).not.toContain(other.schoolNumber);
    }
    await setNameMode(db, admin, "INITIALS");
  });

  test("a class screen lists only that class's students", async () => {
    const { student: inClass, classroom: cls, other } = await screenDesk();
    const data = await classScreenData(db, cls.id);
    const labels = data!.students.map((s) => s.label);
    expect(labels).toContain(maskInitials(inClass.firstName, inClass.lastName));
    expect(labels).not.toContain(maskInitials(other.firstName, other.lastName));
  });

  test("BR-009 a delivery does not grow the school's eco total", async () => {
    const desk = await screenDesk();
    const [ref] = await db
      .select({ id: environmentalReference.id })
      .from(environmentalReference)
      .where(and(eq(environmentalReference.catalogVersionId, desk.versionId), eq(environmentalReference.referenceCode, "KYF-01")));
    const before = (await schoolScreenData(db))!.eco.co2Kg;
    const item = await registerItem(db, desk.staff, {
      studentId: desk.student.id,
      category: "clothing",
      name: "Tişört",
      attributes: {},
      referenceId: ref.id,
      bringPoints: 6,
      takePoints: 4,
    });
    const afterIntake = (await schoolScreenData(db))!.eco.co2Kg;
    await deliverItem(db, desk.staff, { itemId: item.id, studentId: desk.other.id });
    const afterDelivery = (await schoolScreenData(db))!.eco.co2Kg;

    expect(afterIntake - before).toBeCloseTo(7);
    expect(afterDelivery).toBeCloseTo(afterIntake);
  });
});
