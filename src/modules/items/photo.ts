import sharp from "sharp";
import { DomainError } from "@/lib/errors";

const MAX_SIDE = 1200;

/**
 * AD-16 / KVKK: re-encodes an uploaded photo as a ≤1200 px JPEG. Applies the EXIF orientation
 * first, then drops all metadata (sharp writes none unless asked), so GPS and device data are gone.
 */
export async function processPhoto(data: ArrayBuffer): Promise<Buffer> {
  try {
    return await sharp(Buffer.from(data), { failOn: "error" })
      .rotate()
      .resize({ width: MAX_SIDE, height: MAX_SIDE, fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 80 })
      .toBuffer();
  } catch {
    throw new DomainError("Fotoğraf okunamadı. JPEG veya PNG bir fotoğraf seçin.");
  }
}
