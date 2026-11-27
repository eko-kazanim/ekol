"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ScanButton } from "./scan-button";
import type { ScanFormat } from "./scanner";

/** Puts the scanned text into a search param of the current page (e.g. ?q=O-R2T-9XWD). */
export function ScanToQuery({ formats, extra }: { formats: ScanFormat[]; extra?: Record<string, string> }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  return (
    <ScanButton
      formats={formats}
      onDetect={(text) => {
        const next = new URLSearchParams(params);
        next.set("q", text);
        for (const [k, v] of Object.entries(extra ?? {})) next.set(k, v);
        router.push(`${pathname}?${next}`);
      }}
    />
  );
}
