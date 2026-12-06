import sharp from "sharp";
import { expect, test } from "vitest";
import { deletePhoto, readPhoto, savePhoto } from "@/lib/storage";
import { withRollback } from "@/test/db";
import { processPhoto } from "./photo";

async function phonePhoto() {
  // A large photo carrying GPS and device EXIF, like one straight from a phone camera.
  const buffer = await sharp({ create: { width: 4000, height: 3000, channels: 3, background: "#7a9" } })
    .jpeg()
    .withExif({
      IFD0: { Make: "TestPhone", Model: "X1" },
      IFD3: { GPSLatitudeRef: "N", GPSLatitude: "41/1 0/1 0/1", GPSLongitudeRef: "E", GPSLongitude: "29/1 0/1 0/1" },
    })
    .toBuffer();
  expect((await sharp(buffer).metadata()).exif).toBeDefined();
  return buffer;
}

test("AD-16 a processed photo is at most 1200 px and carries no EXIF (location, device)", async () => {
  const input = await phonePhoto();
  const out = await processPhoto(input.buffer.slice(input.byteOffset, input.byteOffset + input.byteLength) as ArrayBuffer);
  const meta = await sharp(out).metadata();

  expect(meta.format).toBe("jpeg");
  expect(Math.max(meta.width!, meta.height!)).toBe(1200);
  expect(meta.exif).toBeUndefined();
  expect(out.toString("latin1")).not.toContain("TestPhone");
});

test("a file that is not an image is rejected with a user message", async () => {
  await expect(processPhoto(new TextEncoder().encode("not an image").buffer as ArrayBuffer)).rejects.toThrow(/Fotoğraf okunamadı/);
});

test("AD-16 a stored photo is read back only by its key and removed with the item's change", () =>
  withRollback(async (tx) => {
    const key = await savePhoto(tx, Buffer.from("jpeg-bytes"));
    expect((await readPhoto(tx, key))?.toString()).toBe("jpeg-bytes");
    expect(await readPhoto(tx, "../.env")).toBeNull();
    await deletePhoto(tx, key);
    expect(await readPhoto(tx, key)).toBeNull();
  }));
