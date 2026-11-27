import path from "node:path";
import { Document, Font, Image, Page, renderToBuffer, StyleSheet, Text, View } from "@react-pdf/renderer";
import QRCode from "qrcode";
import type { ProductCategory } from "@/modules/catalog/schema";

// AD-14: labels are rendered on the server with an embedded font so ğ, ş, İ print the same everywhere.
// Noto Sans (OFL, see assets/fonts/OFL.txt) comes as Latin and Latin Extended (Turkish letters) files;
// react-pdf falls back from the first family to the second per glyph. The files live in the repo and
// are traced into the production build by next.config.ts (outputFileTracingIncludes).
const fontDir = path.join(process.cwd(), "assets/fonts");
for (const [family, subset] of [["NotoLatin", "latin"], ["NotoLatinExt", "latin-ext"]] as const) {
  Font.register({
    family,
    fonts: [
      { src: path.join(fontDir, `noto-sans-${subset}-400-normal.woff`), fontWeight: 400 },
      { src: path.join(fontDir, `noto-sans-${subset}-700-normal.woff`), fontWeight: 700 },
    ],
  });
}
Font.registerHyphenationCallback((word) => [word]);

const MM = 2.8346;

// 60×40 mm thermal roll until the printer is chosen; A4 sheet of 3×7 (63.5×38.1 mm) as the fallback.
export const LABEL_FORMATS = {
  thermal: { label: [60, 40], page: [60, 40], columns: 1, rows: 1, margin: [0, 0], gap: 0 },
  a4: { label: [63.5, 38.1], page: [210, 297], columns: 3, rows: 7, margin: [15.15, 7.2], gap: 2.5 },
} as const;
export type LabelFormat = keyof typeof LABEL_FORMATS;

const CATEGORY_STYLE: Record<ProductCategory, { label: string; color: string }> = {
  book: { label: "Kitap", color: "#2563eb" },
  toy: { label: "Oyuncak", color: "#ea580c" },
  clothing: { label: "Kıyafet", color: "#16a34a" },
};

export type LabelItem = {
  code: string;
  name: string;
  category: ProductCategory;
  takePoints: number;
  co2Kg: string;
  waterLiter: string;
  energyKwh: string;
  wasteKg: string;
};

const amount = (v: string) => Number(v).toLocaleString("tr-TR", { maximumFractionDigits: 2 });

const s = StyleSheet.create({
  label: { fontFamily: ["NotoLatin", "NotoLatinExt"], padding: 2.5 * MM, flexDirection: "column", gap: 1 * MM },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  brand: { fontSize: 6, fontWeight: 700 },
  chip: { fontSize: 6, color: "white", paddingHorizontal: 3, paddingVertical: 1, borderRadius: 2 },
  name: { fontSize: 8, fontWeight: 700, maxLines: 2, textOverflow: "ellipsis" },
  body: { flexDirection: "row", gap: 2 * MM, flexGrow: 1 },
  qrBox: { alignItems: "center", gap: 1 },
  code: { fontSize: 6.5, fontWeight: 700, letterSpacing: 0.3 },
  eco: { flexGrow: 1, gap: 0.5 },
  ecoTitle: { fontSize: 5.5, fontWeight: 700 },
  ecoRow: { fontSize: 6 },
  sub: { fontSize: 4, verticalAlign: "sub" },
  points: { fontSize: 6.5, fontWeight: 700 },
});

function Label({ item, qr, size }: { item: LabelItem; qr: string; size: readonly [number, number] }) {
  const cat = CATEGORY_STYLE[item.category];
  const qrSize = (size[1] - 17) * MM;
  return (
    <View style={[s.label, { width: size[0] * MM, height: size[1] * MM, borderLeft: `3pt solid ${cat.color}` }]}>
      <View style={s.header}>
        <Text style={s.brand}>EKO-KÜLTÜR · Eko-Kazanım Merkezi</Text>
        <Text style={[s.chip, { backgroundColor: cat.color }]}>{cat.label}</Text>
      </View>
      <Text style={s.name}>{item.name}</Text>
      <View style={s.body}>
        <View style={s.qrBox}>
          {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf Image has no alt */}
          <Image src={qr} style={{ width: qrSize, height: qrSize }} />
          <Text style={s.code}>{item.code}</Text>
        </View>
        <View style={s.eco}>
          <Text style={s.ecoTitle}>Dünya&apos;nın Bu Ürün İçin Ödediği Bedel</Text>
          {/* The "₂" glyph is not in the font subsets, so the 2 is drawn as a real subscript. */}
          <Text style={s.ecoRow}>
            CO<Text style={s.sub}>2</Text>e: {amount(item.co2Kg)} kg
          </Text>
          <Text style={s.ecoRow}>Su: {amount(item.waterLiter)} L</Text>
          <Text style={s.ecoRow}>Enerji: {amount(item.energyKwh)} kWh</Text>
          <Text style={s.ecoRow}>Atık: {amount(item.wasteKg)} kg</Text>
        </View>
      </View>
      <Text style={s.points}>Bu ürünü aldığında kazanacağın puan: {item.takePoints}</Text>
    </View>
  );
}

/** Ek A content; the QR carries only the item code, never student data (FR-LB-02). */
export async function renderLabelsPdf(items: LabelItem[], format: LabelFormat): Promise<Buffer> {
  const f = LABEL_FORMATS[format];
  const qrs = await Promise.all(items.map((i) => QRCode.toDataURL(i.code, { margin: 0, width: 240, errorCorrectionLevel: "M" })));
  const perPage = f.columns * f.rows;
  const pages = Array.from({ length: Math.ceil(items.length / perPage) }, (_, p) => items.slice(p * perPage, (p + 1) * perPage));

  return renderToBuffer(
    <Document title="Ürün etiketleri">
      {pages.map((pageItems, p) => (
        <Page
          key={p}
          size={[f.page[0] * MM, f.page[1] * MM]}
          style={{
            paddingTop: f.margin[0] * MM,
            paddingHorizontal: f.margin[1] * MM,
            flexDirection: "row",
            flexWrap: "wrap",
            columnGap: f.gap * MM,
          }}
        >
          {pageItems.map((item, i) => (
            <Label key={item.code} item={item} qr={qrs[p * perPage + i]} size={f.label} />
          ))}
        </Page>
      ))}
    </Document>,
  );
}
