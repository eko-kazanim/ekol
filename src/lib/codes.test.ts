import { expect, test } from "vitest";
import { generateCode, parseCode } from "./codes";

const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

test("AD-10 generated codes have the documented shape and parse back", () => {
  for (let i = 0; i < 200; i++) {
    const code = generateCode("O");
    expect(code).toMatch(/^O-[0-9A-HJKMNP-TV-Z]{3}-[0-9A-HJKMNP-TV-Z]{4}$/);
    expect(parseCode(code, "O")).toBe(code);
  }
});

test("AD-10 manual entry is forgiving about case, dashes and look-alike letters", () => {
  const code = generateCode("O");
  const sloppy = code.toLowerCase().replace(/-/g, " ").replace(/0/g, "o").replace(/1/g, "l");
  expect(parseCode(sloppy, "O")).toBe(code);
});

test("AD-10 any single wrong character is rejected", () => {
  const code = generateCode("O");
  const body = code.replace(/^O-|-/g, "");
  for (let pos = 0; pos < body.length; pos++) {
    for (const c of ALPHABET) {
      if (c === body[pos]) continue;
      const typo = body.slice(0, pos) + c + body.slice(pos + 1);
      expect(parseCode(`O${typo}`, "O")).toBeNull();
    }
  }
});

test("AD-10 swapping two adjacent different characters is rejected (except the 0/Z blind spot)", () => {
  for (let i = 0; i < 50; i++) {
    const body = generateCode("O").replace(/^O-|-/g, "");
    for (let pos = 0; pos < body.length - 1; pos++) {
      const pair = [body[pos], body[pos + 1]].sort().join("");
      if (body[pos] === body[pos + 1] || pair === "0Z") continue;
      const swapped = body.slice(0, pos) + body[pos + 1] + body[pos] + body.slice(pos + 2);
      expect(parseCode(`O${swapped}`, "O")).toBeNull();
    }
  }
});

test("a student code is not accepted where an item code is expected", () => {
  expect(parseCode(generateCode("O"), "U")).toBeNull();
});
