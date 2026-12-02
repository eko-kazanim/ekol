"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import type { ActionState } from "@/components/action-state";
import { requireUser, type CurrentUser } from "@/lib/auth/session";
import { db, type Db } from "@/lib/db";
import { DomainError } from "@/lib/errors";
import { withIdempotency } from "@/lib/idempotency";
import { ecoMetric, screenNameMode } from "@/modules/screen/schema";
import { createDevice, revokeDevice, setEquivalent, setNameMode } from "@/modules/screen/service";

async function run<T extends ActionState>(requestId: unknown, fn: (tx: Db, me: CurrentUser) => Promise<T>): Promise<ActionState> {
  const me = await requireUser();
  const key = z.uuid().safeParse(requestId);
  if (!key.success) return { error: "Geçersiz istek." };
  try {
    const result = await withIdempotency(db, key.data, me.id, (tx) => fn(tx, me));
    refresh();
    return result;
  } catch (error) {
    if (error instanceof DomainError) return { error: error.message };
    throw error;
  }
}

export type DeviceState = ActionState & { link?: string };

const newDevice = z.object({ name: z.string().trim().min(2, "Ekran adı girin."), classroomId: z.string() });

export async function createDeviceAction(_prev: DeviceState, formData: FormData): Promise<DeviceState> {
  const input = newDevice.safeParse(Object.fromEntries(formData));
  if (!input.success) return { error: input.error.issues[0].message };
  // The token leaves the server once, in this response; it is never stored in the idempotency result.
  const issued: { token?: string } = {};
  const result = await run(formData.get("requestId"), async (tx, me) => {
    const created = await createDevice(tx, me, { name: input.data.name, classroomId: input.data.classroomId || undefined });
    issued.token = created.token;
    return { ok: true, message: `"${input.data.name}" ekranı oluşturuldu.` };
  });
  if (!issued.token) {
    // A replayed request: the device exists but its link cannot be shown again.
    return result.ok ? { ...result, message: "Ekran zaten oluşturuldu; bağlantıyı kaybettiyseniz iptal edip yeniden oluşturun." } : result;
  }
  return { ...result, link: `${process.env.BETTER_AUTH_URL}/screen/${issued.token}` };
}

export async function revokeDeviceAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const id = z.uuid().parse(formData.get("id"));
  return run(formData.get("requestId"), async (tx, me) => {
    await revokeDevice(tx, me, id);
    return { ok: true };
  });
}

export async function setNameModeAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const mode = z.enum(screenNameMode.enumValues).parse(formData.get("nameMode"));
  return run(formData.get("requestId"), async (tx, me) => {
    await setNameMode(tx, me, mode);
    return { ok: true, message: "Kaydedildi." };
  });
}

const equivalent = z.object({
  metric: z.enum(ecoMetric.enumValues),
  label: z.string(),
  factor: z.string(),
  source: z.string(),
});

export async function setEquivalentAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const input = equivalent.safeParse(Object.fromEntries(formData));
  if (!input.success) return { error: "Geçersiz istek." };
  return run(formData.get("requestId"), async (tx, me) => {
    await setEquivalent(tx, me, input.data);
    return { ok: true, message: input.data.label.trim() ? "Kaydedildi." : "Kaldırıldı." };
  });
}
