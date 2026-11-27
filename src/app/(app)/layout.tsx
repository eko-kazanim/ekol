import { Suspense } from "react";
import { requireUser } from "@/lib/auth/session";
import { can } from "@/lib/policy";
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
      <div className="flex flex-1 flex-col pb-16 lg:pb-0 print:pb-0">{children}</div>
    </div>
  );
}

async function Nav() {
  const me = await requireUser();
  const allowed = NAV_ITEMS.filter((item) => item.action === null || can(me, item.action)).map((i) => i.href);
  return <NavBar allowed={allowed} userName={me.name} />;
}
