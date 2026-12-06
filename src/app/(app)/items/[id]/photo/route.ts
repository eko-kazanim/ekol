import { z } from "zod";
import { auth } from "@/lib/auth/auth";
import type { UserRole } from "@/lib/auth/schema";
import { db } from "@/lib/db";
import { readPhoto } from "@/lib/storage";
import { getItemPhotoKey } from "@/modules/items/service";

// Photos are only served to signed-in staff, never from a public URL (AD-16).
export async function GET(request: Request, { params }: RouteContext<"/items/[id]/photo">) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session || session.user.status !== "ACTIVE") return new Response(null, { status: 401 });
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return new Response(null, { status: 404 });

  let key;
  try {
    key = await getItemPhotoKey(db, { id: session.user.id, role: session.user.role as UserRole }, id);
  } catch {
    return new Response(null, { status: 403 });
  }
  const photo = key ? await readPhoto(db, key) : null;
  if (!photo) return new Response(null, { status: 404 });

  return new Response(new Uint8Array(photo), {
    headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=3600" },
  });
}
