"use client";

import { FormMessage } from "@/components/form-message";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useIdempotentAction } from "@/components/use-idempotent-action";
import { createGoalAction } from "./actions";

export function GoalForm({ yearStart, yearEnd }: { yearStart: string; yearEnd: string }) {
  const [state, onSubmit, pending] = useIdempotentAction(createGoalAction, { resetOnSuccess: true });

  return (
    <form onSubmit={onSubmit} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <div className="flex flex-col gap-2">
        <Label htmlFor="scope">Kimin hedefi</Label>
        <select id="scope" name="scope" className="h-11 sm:h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm">
          <option value="STUDENT">Her öğrenci için</option>
          <option value="CLASS">Her sınıf için</option>
        </select>
      </div>
      <div className="flex flex-col gap-2 lg:col-span-2">
        <Label htmlFor="title">Hedef adı</Label>
        <Input id="title" name="title" required placeholder="Örn. Kasım hedefi" />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="targetPoints">Hedef puan</Label>
        <Input id="targetPoints" name="targetPoints" type="number" min={1} required />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="startsOn">Başlangıç</Label>
        <Input id="startsOn" name="startsOn" type="date" min={yearStart} max={yearEnd} required />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="endsOn">Bitiş</Label>
        <Input id="endsOn" name="endsOn" type="date" min={yearStart} max={yearEnd} required />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="thresholdPercent">Ara eşik (%)</Label>
        <Input id="thresholdPercent" name="thresholdPercent" type="number" min={1} max={99} defaultValue={75} required />
      </div>
      <div className="flex items-end">
        <Button type="submit" disabled={pending}>
          Hedef oluştur
        </Button>
      </div>
      <div className="sm:col-span-2 lg:col-span-3">
        <FormMessage state={state} />
      </div>
    </form>
  );
}
