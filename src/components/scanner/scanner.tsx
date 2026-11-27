"use client";

import { useEffect, useRef, useState } from "react";

export type ScanFormat = "qr_code" | "ean_13";

type Detector = { detect(source: HTMLVideoElement): Promise<{ rawValue: string }[]> };

// Native BarcodeDetector where the browser has it (Android Chrome); otherwise the ZXing WASM
// ponyfill, loaded from our own server rather than the default CDN (AD-09).
async function createDetector(formats: ScanFormat[]): Promise<Detector> {
  const Native = (globalThis as { BarcodeDetector?: { new (o: { formats: string[] }): Detector; getSupportedFormats(): Promise<string[]> } })
    .BarcodeDetector;
  if (Native) {
    const supported = await Native.getSupportedFormats();
    if (formats.every((f) => supported.includes(f))) return new Native({ formats });
  }
  const { BarcodeDetector, prepareZXingModule } = await import("barcode-detector/ponyfill");
  prepareZXingModule({
    overrides: {
      locateFile: (file: string, prefix: string) => (file.endsWith(".wasm") ? "/zxing/zxing_reader.wasm" : prefix + file),
    },
  });
  return new BarcodeDetector({ formats });
}

function cameraError(error: unknown): string {
  if (!navigator.mediaDevices?.getUserMedia) {
    return "Kamera yalnız güvenli bağlantıda (HTTPS) açılır. Kodu elle yazabilirsiniz.";
  }
  if (error instanceof DOMException && error.name === "NotAllowedError") {
    return "Kamera izni verilmedi. Tarayıcı ayarlarından izin verin ya da kodu elle yazın.";
  }
  if (error instanceof DOMException && error.name === "NotFoundError") return "Bu cihazda kamera bulunamadı.";
  return "Kamera açılamadı. Kodu elle yazabilirsiniz.";
}

const SCAN_INTERVAL_MS = 200;

/** Opens the back camera, reports the first code it reads, then releases the camera. */
export function Scanner({ formats, onDetect }: { formats: ScanFormat[]; onDetect: (text: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);
  const onDetectRef = useRef(onDetect);
  useEffect(() => {
    onDetectRef.current = onDetect;
  });
  const formatsKey = formats.join(",");

  useEffect(() => {
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;

    const stop = () => {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };

    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" } },
          audio: false,
        });
        if (stopped) return stop();
        const el = video.current!;
        el.srcObject = stream;
        await el.play();
        const detector = await createDetector(formatsKey.split(",") as ScanFormat[]);

        const tick = async () => {
          if (stopped) return;
          if (el.readyState >= el.HAVE_ENOUGH_DATA) {
            const [found] = await detector.detect(el).catch(() => []);
            if (found?.rawValue && !stopped) {
              stop();
              onDetectRef.current(found.rawValue);
              return;
            }
          }
          timer = setTimeout(tick, SCAN_INTERVAL_MS);
        };
        tick();
      } catch (e) {
        if (!stopped) setError(cameraError(e));
        stop();
      }
    })();

    return stop;
  }, [formatsKey]);

  if (error) return <p className="p-4 text-sm text-destructive">{error}</p>;
  return (
    <div className="relative overflow-hidden rounded-lg bg-black">
      <video ref={video} muted playsInline className="aspect-[3/4] w-full object-cover sm:aspect-video" />
      <div className="pointer-events-none absolute inset-[20%] rounded-xl border-2 border-white/80" />
    </div>
  );
}
