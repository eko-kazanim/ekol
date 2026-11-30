"use client";

import { useActionState } from "react";
import type { FormAction } from "@/components/action-state";
import { FormMessage } from "@/components/form-message";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { submitHandler } from "@/components/use-idempotent-action";

export function AcceptForm({ action }: { action: FormAction }) {
  const [state, formAction, pending] = useActionState(action, {});

  return (
    <form onSubmit={submitHandler(formAction)} className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Label htmlFor="password">Parola (en az 8 karakter)</Label>
        <Input id="password" name="password" type="password" autoComplete="new-password" minLength={8} required />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="confirm">Parola (tekrar)</Label>
        <Input id="confirm" name="confirm" type="password" autoComplete="new-password" minLength={8} required />
      </div>
      <FormMessage state={state} />
      <Button type="submit" size="lg" disabled={pending}>
        {pending ? "Kaydediliyor…" : "Hesabımı aç"}
      </Button>
    </form>
  );
}
