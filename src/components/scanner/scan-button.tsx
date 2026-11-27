"use client";

import { ScanLine, X } from "lucide-react";
import dynamic from "next/dynamic";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { ScanFormat } from "./scanner";

// Loaded only when opened, so pages do not pay for the camera code (or the WASM on iPhone).
const Scanner = dynamic(() => import("./scanner").then((m) => m.Scanner), {
  ssr: false,
  loading: () => <p className="p-4 text-sm">Kamera hazırlanıyor…</p>,
});

type Props = { formats: ScanFormat[]; onDetect: (text: string) => void; label?: string; title?: string };

export function ScanButton({ formats, onDetect, label = "Okut", title = "Kodu kameraya gösterin" }: Props) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>
        <ScanLine className="size-4" />
        {label}
      </Button>
      {open && (
        <div className="fixed inset-0 z-40 flex flex-col gap-3 bg-background p-4" role="dialog" aria-label={title}>
          <div className="flex items-center justify-between">
            <span className="font-medium">{title}</span>
            <button type="button" onClick={() => setOpen(false)} className="rounded-md p-2" aria-label="Kapat">
              <X className="size-5" />
            </button>
          </div>
          <Scanner
            formats={formats}
            onDetect={(text) => {
              setOpen(false);
              onDetect(text);
            }}
          />
        </div>
      )}
    </>
  );
}
