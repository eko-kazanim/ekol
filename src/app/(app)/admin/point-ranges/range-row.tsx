"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useIdempotentAction } from "@/components/use-idempotent-action";
import { setPointRangeAction } from "../catalog/actions";

type Range = { bringMin: number | null; bringMax: number | null; takeMin: number | null; takeMax: number | null };

const FIELDS = [
  ["bringMin", "Getirme alt"],
  ["bringMax", "Getirme üst"],
  ["takeMin", "Alma alt"],
  ["takeMax", "Alma üst"],
] as const;

export function RangeRow({ referenceCode, range }: { referenceCode: string; range: Range }) {
  const [state, formAction, pending] = useIdempotentAction(setPointRangeAction);

  return (
    <form action={formAction} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="referenceCode" value={referenceCode} />
      {FIELDS.map(([name, label]) => (
        <Input
          key={name}
          name={name}
          type="number"
          min={0}
          step={1}
          required
          aria-label={label}
          placeholder={label}
          defaultValue={range[name] ?? ""}
          className="w-20"
        />
      ))}
      <Button type="submit" size="sm" variant="outline" disabled={pending}>
        Kaydet
      </Button>
      {state.error && <span className="text-xs text-destructive">{state.error}</span>}
      {state.ok && <span className="text-xs text-muted-foreground">{state.message}</span>}
    </form>
  );
}
