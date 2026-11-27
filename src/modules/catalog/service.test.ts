import { eq } from "drizzle-orm";
import { expect, test } from "vitest";
import { db } from "@/lib/db";
import { catalogWorkbook, REFS, setupDesk } from "@/test/desk";
import { environmentalReference } from "./schema";
import { createCatalogDraft, getActiveCatalog, matchReferences } from "./service";

test("AC-03 a file with errors is not stored and the active catalog stays", async () => {
  const { admin, versionId } = await setupDesk(db);
  const bad = await catalogWorkbook([
    { reference_code: "X-1", category: "araba", reference_name: "?", co2_kg: 1, water_liter: 1, energy_kwh: 1, waste_kg: 1 },
    { reference_code: "X-2", category: "toy", reference_name: "Top", co2_kg: "çok", water_liter: 1, energy_kwh: 1, waste_kg: 1 },
  ]);
  const result = await createCatalogDraft(db, admin, "bad.xlsx", bad);

  expect(result.errors).toEqual([
    { line: 2, message: expect.stringContaining("Bilinmeyen kategori") },
    { line: 3, message: expect.stringContaining("co2_kg") },
  ]);
  expect((await getActiveCatalog(db))?.id).toBe(versionId);
});

test("every catalog gets a 'Diğer' type per category; ISBN and decimal commas are normalized", async () => {
  const { versionId } = await setupDesk(db);
  const refs = await db.select().from(environmentalReference).where(eq(environmentalReference.catalogVersionId, versionId));

  expect(refs.map((r) => r.referenceCode).sort()).toEqual(
    [...REFS.map((r) => r.reference_code), "DIGER-KITAP", "DIGER-KIYAFET", "DIGER-OYUNCAK"].sort(),
  );
  const book = refs.find((r) => r.referenceCode === "KTP-01")!;
  expect(book.isbn).toBe("9789750700011");
  expect(book.co2Kg).toBe("2.500");
});

test("FR-EC-03 ISBN matches exactly; names match without Turkish letters; 'Diğer' is always offered", async () => {
  const { staff } = await setupDesk(db);

  const byIsbn = await matchReferences(db, staff, "book", "9789750700011");
  expect(byIsbn[0].referenceCode).toBe("KTP-01");

  const byName = await matchReferences(db, staff, "clothing", "tisort");
  expect(byName.map((m) => m.referenceCode)).toEqual(["KYF-01", "DIGER-KIYAFET"]);
});
