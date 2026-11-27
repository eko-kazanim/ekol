import { randomInt } from "node:crypto";

// AD-10 short codes, e.g. student card "O-R2T-9XWD", product item "U-K7M-4QZ8".
// Body: 6 random Crockford Base32 characters + 1 check character.
// The check uses Luhn mod 32 instead of Crockford's mod-37 symbols (*~$=U), so every
// character stays typeable; it catches any single wrong character and every adjacent swap
// except 0↔Z (the Luhn blind spot, like 0↔9 in base 10).
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const BODY_LENGTH = 6;

export type CodePrefix = "O" | "U";

function checkChar(body: string): string {
  let factor = 2;
  let sum = 0;
  for (let i = body.length - 1; i >= 0; i--) {
    let addend = factor * ALPHABET.indexOf(body[i]);
    factor = factor === 2 ? 1 : 2;
    addend = Math.floor(addend / 32) + (addend % 32);
    sum += addend;
  }
  return ALPHABET[(32 - (sum % 32)) % 32];
}

function format(prefix: CodePrefix, body: string): string {
  return `${prefix}-${body.slice(0, 3)}-${body.slice(3)}`;
}

export function generateCode(prefix: CodePrefix): string {
  let body = "";
  for (let i = 0; i < BODY_LENGTH; i++) body += ALPHABET[randomInt(32)];
  return format(prefix, body + checkChar(body));
}

/**
 * Normalizes scanned or typed input to the canonical form, or returns null if it is not a valid code.
 * Accepts lowercase, missing dashes and the Crockford look-alikes (O→0, I/L→1) in the body.
 */
export function parseCode(input: string, prefix: CodePrefix): string | null {
  const compact = input.toUpperCase().replace(/[^0-9A-Z]/g, "");
  if (compact.length !== BODY_LENGTH + 2 || compact[0] !== prefix) return null;
  const body = compact
    .slice(1)
    .replace(/O/g, "0")
    .replace(/[IL]/g, "1");
  if ([...body].some((c) => !ALPHABET.includes(c))) return null;
  const data = body.slice(0, BODY_LENGTH);
  return checkChar(data) === body[BODY_LENGTH] ? format(prefix, body) : null;
}
