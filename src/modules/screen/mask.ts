// FA §8.2 / AD-20: how a student appears on a public screen. Masking happens on the server;
// full names and school numbers never reach the screen.

// First two letters of each name part, as the school manager asked: "Ayşe Yılmaz" → "Ay. Yı.".
// Array.from keeps Turkish letters (ğ, ş, İ) whole.
export function maskInitials(firstName: string, lastName: string): string {
  const part = (name: string) =>
    name
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .map((word) => `${Array.from(word).slice(0, 2).join("")}.`)
      .join(" ");
  return `${part(firstName)} ${part(lastName)}`.trim();
}

// The manager's "EKO630L" format: the school number between a fixed prefix and a letter derived
// from it. This is a display format, not anonymisation: the number is still readable.
const SUFFIX_LETTERS = "ABCDEFGHJKLMNPRSTUVYZ";

export function maskNumber(schoolNumber: string): string {
  const digits = schoolNumber.replace(/\D/g, "") || schoolNumber;
  let sum = 0;
  for (let i = 0; i < digits.length; i++) sum += (i + 1) * digits.charCodeAt(i);
  return `EKO${digits}${SUFFIX_LETTERS[sum % SUFFIX_LETTERS.length]}`;
}
