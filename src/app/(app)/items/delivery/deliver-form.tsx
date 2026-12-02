"use client";

import { FormMessage } from "@/components/form-message";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useIdempotentAction } from "@/components/use-idempotent-action";
import { deliverAction } from "./actions";

type Props = {
  itemId: string;
  studentId: string;
  // The quota is full and the user may override it with a reason (FR-DL-05).
  needsException: boolean;
  blocked: boolean;
};

export function DeliverForm({ itemId, studentId, needsException, blocked }: Props) {
  const [state, onSubmit, pending] = useIdempotentAction(deliverAction);

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3">
      <input type="hidden" name="itemId" value={itemId} />
      <input type="hidden" name="studentId" value={studentId} />
      {needsException && (
        <div className="flex flex-col gap-2">
          <Label htmlFor="exceptionReason">Kota istisnası gerekçesi</Label>
          <Input id="exceptionReason" name="exceptionReason" required minLength={3} placeholder="Neden bu hafta bir ürün daha?" />
        </div>
      )}
      <FormMessage state={state} />
      <Button type="submit" size="lg" disabled={pending || blocked} className="w-full sm:w-auto sm:self-start">
        {pending ? "Teslim ediliyor…" : needsException ? "Gerekçeyle istisna ver ve teslim et" : "Teslim et"}
      </Button>
    </form>
  );
}
