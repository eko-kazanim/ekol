import { Suspense } from "react";
import { requireUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { can } from "@/lib/policy";
import { pendingBonusCount } from "@/modules/bonus/service";
import { pendingCorrectionCount } from "@/modules/items/corrections";
import { unreadCount } from "@/modules/notifications/service";
import { seenTours } from "@/modules/tour/service";
import { sweepIfDue } from "@/modules/notifications/sweep";
import { NavBar } from "./nav-bar";
import { NAV_ITEMS } from "./nav-items";

// The session is read inside a Suspense boundary, not at the layout's top level,
// so {children} is not held behind it (Cache Components).
export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex min-h-full flex-1 flex-col">
      <Suspense fallback={<div className="h-14 border-b print:hidden" />}>
        <Nav />
      </Suspense>
      <div className="flex flex-1 flex-col pb-16 xl:pb-0 print:pb-0">{children}</div>
    </div>
  );
}

async function Nav() {
  const me = await requireUser();
  const allowed = NAV_ITEMS.filter((item) => item.action === null || can(me, item.action)).map((i) => i.href);
  // A failed check must not take the menu down; it runs again on a later request.
  await sweepIfDue(db).catch((error) => console.error("notification sweep failed", error));
  // Approvers see how many bonus proposals and correction requests wait for them.
  const badges = { "/bonus": await pendingBonusCount(db, me), "/items": await pendingCorrectionCount(db, me) };
  return (
    <NavBar
      allowed={allowed}
      userName={me.name}
      badges={badges}
      unread={await unreadCount(db, me)}
      seenTours={await seenTours(db, me)}
    />
  );
}
