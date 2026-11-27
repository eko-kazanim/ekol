import { expect, test } from "vitest";
import { generateCode } from "@/lib/codes";
import { renderLabelsPdf, type LabelItem } from "./labels";

const item = (): LabelItem => ({
  code: generateCode("U"),
  name: "Şeker Portakalı – Çocuk Kitabı (İkinci Baskı)",
  category: "book",
  takePoints: 12,
  co2Kg: "2.5",
  waterLiter: "120",
  energyKwh: "3.25",
  wasteKg: "0.4",
});

test("AD-14 thermal and A4 label PDFs render with the embedded Turkish font", async () => {
  const thermal = await renderLabelsPdf([item(), item()], "thermal");
  const a4 = await renderLabelsPdf(Array.from({ length: 22 }, item), "a4");

  expect(thermal.subarray(0, 5).toString()).toBe("%PDF-");
  // One label per page on a roll; 21 per A4 sheet, so 22 labels need two sheets.
  expect(thermal.toString("latin1").match(/\/Type \/Page\b/g)).toHaveLength(2);
  expect(a4.toString("latin1").match(/\/Type \/Page\b/g)).toHaveLength(2);
  // Both subsets are embedded: Latin for ASCII, Latin Extended for ğ/ş/İ/ı.
  expect(thermal.toString("latin1").match(/\/BaseFont \/[A-Z]{6}\+NotoSans/g)!.length).toBeGreaterThanOrEqual(2);
});
