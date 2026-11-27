import { expect, test } from "vitest";
import { isbnFromEan } from "./isbn";

test("a 978/979 EAN-13 with a valid check digit is an ISBN", () => {
  expect(isbnFromEan("9780306406157")).toBe("9780306406157");
  expect(isbnFromEan("979-10-90636-07-1")).toBe("9791090636071");
});

test("other barcodes and misreads are not ISBNs", () => {
  expect(isbnFromEan("8690504000013")).toBeNull(); // a grocery EAN-13
  expect(isbnFromEan("9780306406158")).toBeNull(); // wrong check digit
  expect(isbnFromEan("978030640615")).toBeNull(); // too short
});
