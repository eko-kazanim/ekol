import path from "node:path";
import { Font } from "@react-pdf/renderer";

// AD-14: PDFs are rendered on the server with an embedded font so ğ, ş, İ print the same everywhere.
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

export const PDF_FONT = ["NotoLatin", "NotoLatinExt"];
