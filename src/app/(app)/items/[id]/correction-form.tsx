"use client";

import { FormMessage } from "@/components/form-message";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useIdempotentAction } from "@/components/use-idempotent-action";
import type { ItemStatus, PointRange } from "@/modules/items/schema";
import { correctItemAction } from "./actions";

type Props = {
  itemId: string;
  yearId: string;
  direct: boolean;
  status: ItemStatus;
  values: {
    name: string;
    bringer: string;
    receiver: string;
    bringPoints: number;
    takePoints: number;
    co2Kg: string;
    waterLiter: string;
    energyKwh: string;
    wasteKg: string;
  };
  range: PointRange;
};

const ECO_FIELDS = [
  ["co2Kg", "CO₂e (kg)"],
  ["waterLiter", "Su (L)"],
  ["energyKwh", "Enerji (kWh)"],
  ["wasteKg", "Atık (kg)"],
] as const;

export function CorrectionForm({ itemId, yearId, direct, status, values, range }: Props) {
  const [state, onSubmit, pending] = useIdempotentAction(correctItemAction);
  return (
    <form onSubmit={onSubmit} className="grid gap-3 sm:grid-cols-2">
      <input type="hidden" name="itemId" value={itemId} />
      <input type="hidden" name="yearId" value={yearId} />
      <input type="hidden" name="mode" value={direct ? "direct" : "request"} />
      <Field label="Ürün adı" name="name" defaultValue={values.name} required />
      <Field label="Getiren öğrenci (okul no)" name="bringer" defaultValue={values.bringer} required />
      {status === "DELIVERED" && (
        <Field label="Alan öğrenci (okul no)" name="receiver" defaultValue={values.receiver} required />
      )}
      {status !== "IN_CENTER" && (
        <label className="flex items-center gap-2 text-sm sm:col-span-2">
          <input type="checkbox" name="undo" className="size-4" />
          {status === "DELIVERED"
            ? "Teslimi geri al (ürün merkeze döner, alan öğrencinin puanı geri alınır)"
            : "Düşmeyi geri al (ürün merkeze döner)"}
        </label>
      )}
      <Field
        label={`Getirme puanı (${range.bringMin}–${range.bringMax})`}
        name="bringPoints"
        type="number"
        min={range.bringMin}
        max={range.bringMax}
        defaultValue={values.bringPoints}
        required
      />
      <Field
        label={`Alma puanı (${range.takeMin}–${range.takeMax})`}
        name="takePoints"
        type="number"
        min={range.takeMin}
        max={range.takeMax}
        defaultValue={values.takePoints}
        required
      />
      {ECO_FIELDS.map(([name, label]) => (
        <Field key={name} label={label} name={name} inputMode="decimal" defaultValue={values[name]} required />
      ))}
      <div className="sm:col-span-2">
        <Field label="Gerekçe" name="reason" required minLength={3} placeholder="Örn. yanlış öğrenci seçilmiş" />
      </div>
      <div className="flex flex-col gap-2 sm:col-span-2">
        <Button type="submit" disabled={pending} className="sm:w-fit">
          {direct ? "Düzelt" : "Düzeltme talebi gönder"}
        </Button>
        <FormMessage state={state} />
      </div>
    </form>
  );
}

function Field({ label, name, ...props }: { label: string; name: string } & React.ComponentProps<typeof Input>) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={name}>{label}</Label>
      <Input id={name} name={name} {...props} />
    </div>
  );
}
