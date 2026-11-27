// A book barcode is an EAN-13 in the 978/979 "Bookland" range; that EAN is the ISBN-13.
export function isbnFromEan(ean: string): string | null {
  const digits = ean.replace(/\D/g, "");
  if (!/^97[89]\d{10}$/.test(digits)) return null;
  const sum = [...digits.slice(0, 12)].reduce((s, d, i) => s + Number(d) * (i % 2 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === Number(digits[12]) ? digits : null;
}
