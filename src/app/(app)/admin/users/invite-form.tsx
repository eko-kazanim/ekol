"use client";

import { FormMessage } from "@/components/form-message";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useIdempotentAction } from "@/components/use-idempotent-action";
import type { UserRole } from "@/lib/auth/schema";
import { ROLE_LABELS } from "./labels";
import { createInvitationAction } from "./actions";

export function InviteForm({ roles }: { roles: UserRole[] }) {
  const [state, onSubmit, pending] = useIdempotentAction(createInvitationAction, { resetOnSuccess: true });

  return (
    <form onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-[1fr_1fr_auto_auto] sm:items-end">
      <div className="flex flex-col gap-2">
        <Label htmlFor="name">Ad soyad</Label>
        <Input id="name" name="name" required />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="email">E-posta</Label>
        <Input id="email" name="email" type="email" required />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="role">Rol</Label>
        <select
          id="role"
          name="role"
          required
          defaultValue="PARENT"
          className="h-11 sm:h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm"
        >
          {roles.map((role) => (
            <option key={role} value={role}>
              {ROLE_LABELS[role]}
            </option>
          ))}
        </select>
      </div>
      <Button type="submit" disabled={pending}>
        {pending ? "Gönderiliyor…" : "Davet gönder"}
      </Button>
      <div className="sm:col-span-4">
        <FormMessage state={state} />
      </div>
    </form>
  );
}
