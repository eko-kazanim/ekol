// Copies the ZXing reader WASM next to the app so phones without a native BarcodeDetector
// (iPhone Safari) load it from our server instead of the jsDelivr CDN (AD-09). Runs on postinstall.
import { copyFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const fromBarcodeDetector = createRequire(require.resolve("barcode-detector"));
const source = fromBarcodeDetector.resolve("zxing-wasm/reader/zxing_reader.wasm");
const target = path.join(import.meta.dirname, "..", "public", "zxing", "zxing_reader.wasm");

mkdirSync(path.dirname(target), { recursive: true });
copyFileSync(source, target);
console.log(`zxing_reader.wasm -> ${path.relative(process.cwd(), target)}`);
