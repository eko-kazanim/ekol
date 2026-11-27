import { z } from "zod";
import { auth } from "@/lib/auth/auth";
import type { UserRole } from "@/lib/auth/schema";
import { db } from "@/lib/db";
import { renderLabelsPdf } from "@/modules/items/labels";
import { listItems } from "@/modules/items/service";

const query = z.object({
  ids: z
    .string()
    .transform((v) => v.split(","))
    .pipe(z.array(z.uuid()).min(1).max(200))
    .optional(),
  pending: z.literal("1").optional(),
  format: z.enum(["thermal", "a4"]).default("thermal"),
});

// FR-LB-04/05/07: one label per item, any number of reprints; printing never changes data.
export async function GET(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session || session.user.status !== "ACTIVE") return new Response(null, { status: 401 });
  const actor = { id: session.user.id, role: session.user.role as UserRole };

  const params = query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!params.success || (!params.data.ids && !params.data.pending)) return new Response(null, { status: 400 });

  let items;
  try {
    items = await listItems(db, actor, params.data.ids ? { ids: params.data.ids } : { pendingLabels: true });
  } catch {
    return new Response(null, { status: 403 });
  }
  if (items.length === 0) return new Response("Basılacak etiket yok.", { status: 404 });

  const pdf = await renderLabelsPdf(items, params.data.format);
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": 'inline; filename="etiketler.pdf"',
      "Cache-Control": "no-store",
    },
  });
}
