// Mirrors the SQL expression behind student.search_name; keep both in sync (AD-17).
const FOLD: Record<string, string> = {
  Ç: "C", Ğ: "G", İ: "I", I: "I", Ö: "O", Ş: "S", Ü: "U",
  ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u",
};

export function foldTurkish(text: string): string {
  return text.replace(/[ÇĞİIÖŞÜçğıöşü]/g, (c) => FOLD[c]).toLowerCase();
}
