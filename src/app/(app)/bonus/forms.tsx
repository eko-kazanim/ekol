"use client";

import { useRef } from "react";
import { FormMessage } from "@/components/form-message";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useIdempotentAction } from "@/components/use-idempotent-action";
import { proposeBonusAction, rejectBonusAction, updateBonusSettingsAction } from "./actions";

export function ProposeForm({ studentId, maxPoints }: { studentId: string; maxPoints: number }) {
  const [state, onSubmit, pending] = useIdempotentAction(proposeBonusAction);
  return (
    <form onSubmit={onSubmit} className="grid gap-3 sm:grid-cols-[8rem_1fr_auto] sm:items-end">
      <input type="hidden" name="studentId" value={studentId} />
      <div className="flex flex-col gap-2">
        <Label htmlFor="points">Puan (1–{maxPoints})</Label>
        <Input id="points" name="points" type="number" min={1} max={maxPoints} required />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="reason">Gerekçe</Label>
        <Input id="reason" name="reason" required minLength={3} placeholder="Örn. merkez gününde gönüllü görev" />
      </div>
      <Button type="submit" disabled={pending}>
        Öner
      </Button>
      <div className="sm:col-span-3">
        <FormMessage state={state} />
      </div>
    </form>
  );
}

// FR-BN-07: rejecting asks for a reason.
export function RejectButton({ id }: { id: string }) {
  const [state, onSubmit, pending] = useIdempotentAction(rejectBonusAction);
  const reason = useRef<HTMLInputElement>(null);
  return (
    <form
      onSubmit={(event) => {
        const answer = window.prompt("Ret gerekçesi:");
        if (!answer?.trim()) return event.preventDefault();
        reason.current!.value = answer;
        onSubmit(event);
      }}
      className="inline-flex flex-col items-end gap-1"
    >
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="reason" ref={reason} />
      <Button type="submit" size="sm" variant="destructive" disabled={pending}>
        Reddet
      </Button>
      {state.error && <span className="text-xs text-destructive">{state.error}</span>}
    </form>
  );
}

export function SettingsForm({ maxPerRequest, maxPerStudentYear }: { maxPerRequest: number; maxPerStudentYear: number }) {
  const [state, onSubmit, pending] = useIdempotentAction(updateBonusSettingsAction);
  return (
    <form onSubmit={onSubmit} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
      <div className="flex flex-col gap-2">
        <Label htmlFor="maxPerRequest">Bir öneride en fazla puan</Label>
        <Input id="maxPerRequest" name="maxPerRequest" type="number" min={1} defaultValue={maxPerRequest} required />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="maxPerStudentYear">Öğrenci başına yıllık en fazla</Label>
        <Input id="maxPerStudentYear" name="maxPerStudentYear" type="number" min={1} defaultValue={maxPerStudentYear} required />
      </div>
      <Button type="submit" disabled={pending}>
        Kaydet
      </Button>
      <div className="sm:col-span-3">
        <FormMessage state={state} />
      </div>
    </form>
  );
}
