"use client";

import { FormMessage } from "@/components/form-message";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useIdempotentAction } from "@/components/use-idempotent-action";
import { grantExceptionAction } from "./actions";

export function GrantForm() {
  const [state, onSubmit, pending] = useIdempotentAction(grantExceptionAction, { resetOnSuccess: true });

  return (
    <form onSubmit={onSubmit} className="grid gap-3 sm:grid-cols-[1fr_auto_2fr_auto] sm:items-end">
      <div className="flex flex-col gap-2">
        <Label htmlFor="student">Öğrenci</Label>
        <Input id="student" name="student" placeholder="Kart kodu veya okul no" required />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="category">Kategori</Label>
        <select id="category" name="category" className="h-11 sm:h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm">
          <option value="book">Kitap</option>
          <option value="toy">Oyuncak</option>
          <option value="clothing">Kıyafet</option>
        </select>
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="reason">Gerekçe</Label>
        <Input id="reason" name="reason" required minLength={3} />
      </div>
      <Button type="submit" disabled={pending}>
        İstisna ver
      </Button>
      <div className="sm:col-span-4">
        <FormMessage state={state} />
      </div>
    </form>
  );
}
