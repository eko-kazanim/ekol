"use client";

import { useState } from "react";
import { FormMessage } from "@/components/form-message";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useIdempotentAction } from "@/components/use-idempotent-action";
import type { EcoMetric, ScreenNameMode } from "@/modules/screen/schema";
import { createDeviceAction, setEquivalentAction, setNameModeAction } from "./actions";

const selectClass = "h-11 sm:h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm";

export function DeviceForm({ classes }: { classes: { id: string; code: string }[] }) {
  const [state, onSubmit, pending] = useIdempotentAction(createDeviceAction, { resetOnSuccess: true });
  const [copied, setCopied] = useState(false);

  return (
    <div className="flex flex-col gap-3">
      <form onSubmit={onSubmit} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <div className="flex flex-col gap-2">
          <Label htmlFor="name">Ekran adı</Label>
          <Input id="name" name="name" required placeholder="Örn. Merkez TV, 2-A akıllı tahta" />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="classroomId">Ne gösterilsin</Label>
          <select id="classroomId" name="classroomId" className={selectClass} defaultValue="">
            <option value="">Okul ekranı (tüm okul)</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                Sınıf ekranı: {c.code}
              </option>
            ))}
          </select>
        </div>
        <Button type="submit" disabled={pending}>
          Ekran oluştur
        </Button>
      </form>
      <FormMessage state={state.link ? {} : state} />
      {state.link && (
        <div className="flex flex-col gap-2 rounded-lg border border-green-600/40 bg-green-600/5 p-3 text-sm">
          <strong>Bağlantı yalnız şimdi gösteriliyor; ekranda açın ya da kopyalayın.</strong>
          <code className="break-all rounded bg-background p-2 text-xs">{state.link}</code>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => navigator.clipboard.writeText(state.link!).then(() => setCopied(true))}
            >
              {copied ? "Kopyalandı" : "Kopyala"}
            </Button>
            <a href={state.link} target="_blank" rel="noreferrer" className="self-center underline">
              Yeni sekmede aç
            </a>
          </div>
        </div>
      )}
    </div>
  );
}

export function NameModeForm({ current }: { current: ScreenNameMode }) {
  const [state, onSubmit, pending] = useIdempotentAction(setNameModeAction);
  return (
    <form onSubmit={onSubmit} className="flex flex-wrap items-end gap-3">
      <div className="flex flex-col gap-2">
        <Label htmlFor="nameMode">Öğrenciler ekranda nasıl görünsün</Label>
        <select id="nameMode" name="nameMode" defaultValue={current} className={selectClass}>
          <option value="INITIALS">Sınıf + ad/soyadın ilk iki harfi (2-A · Ay. Yı.)</option>
          <option value="NUMBER">Sınıf + okul numarası biçimi (2-A · EKO630K)</option>
        </select>
      </div>
      <Button type="submit" variant="outline" disabled={pending}>
        Kaydet
      </Button>
      <FormMessage state={state} />
    </form>
  );
}

const METRIC_LABELS: Record<EcoMetric, string> = {
  co2Kg: "1 kg CO₂e",
  waterLiter: "1 L su",
  energyKwh: "1 kWh enerji",
  wasteKg: "1 kg atık",
};

type Equivalent = { label: string; factor: string; source: string } | undefined;

export function EquivalentRow({ metric, value }: { metric: EcoMetric; value: Equivalent }) {
  const [state, onSubmit, pending] = useIdempotentAction(setEquivalentAction);
  return (
    <form onSubmit={onSubmit} className="grid gap-2 sm:grid-cols-[8rem_6rem_1fr_1fr_auto] sm:items-center">
      <input type="hidden" name="metric" value={metric} />
      <span className="text-sm font-medium">{METRIC_LABELS[metric]} ≈</span>
      <Input name="factor" inputMode="decimal" placeholder="katsayı" defaultValue={value?.factor ?? ""} aria-label="Katsayı" />
      <Input name="label" placeholder="ne (örn. km araba yolu)" defaultValue={value?.label ?? ""} aria-label="Karşılık" />
      <Input name="source" placeholder="kaynak" defaultValue={value?.source ?? ""} aria-label="Kaynak" />
      <Button type="submit" variant="outline" disabled={pending}>
        Kaydet
      </Button>
      <div className="sm:col-span-5">
        <FormMessage state={state} />
      </div>
    </form>
  );
}
