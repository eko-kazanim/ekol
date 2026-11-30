"use server";

import { redirect } from "next/navigation";
import type { ActionState } from "@/components/action-state";
import { db } from "@/lib/db";
import { DomainError } from "@/lib/errors";
import { acceptInvitation } from "@/modules/identity/service";

// Accepting is naturally idempotent (the pending→accepted update is conditional), so no request id.
export async function acceptInvitationAction(
  token: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const password = String(formData.get("password") ?? "");
  if (password !== String(formData.get("confirm") ?? "")) {
    return { error: "Parolalar eşleşmiyor." };
  }
  try {
    await acceptInvitation(db, token, password);
  } catch (error) {
    if (error instanceof DomainError) return { error: error.message };
    throw error;
  }
  redirect("/login?welcome=1");
}
