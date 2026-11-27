"use client";

import { FormMessage } from "@/components/form-message";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useIdempotentAction } from "@/components/use-idempotent-action";
import type { NewYear } from "@/modules/school/years";
import { createYearAction } from "./actions";

export function YearForm({ defaults }: { defaults: NewYear }) {
  const [state, formAction, pending] = useIdempotentAction(createYearAction);

  return (
    <form action={formAction} className="grid gap-4 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end">
      <div className="flex flex-col gap-2">
        <Label htmlFor="name">Yıl adı</Label>
        <Input id="name" name="name" defaultValue={defaults.name} required />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="startsOn">Başlangıç</Label>
        <Input id="startsOn" name="startsOn" type="date" defaultValue={defaults.startsOn} required />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="endsOn">Bitiş</Label>
        <Input id="endsOn" name="endsOn" type="date" defaultValue={defaults.endsOn} required />
      </div>
      <Button type="submit" disabled={pending}>
        Yılı aç
      </Button>
      <div className="sm:col-span-4">
        <FormMessage state={state} />
      </div>
    </form>
  );
}
