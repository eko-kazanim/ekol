"use client";

import {
  Award,
  BarChart3,
  Bell,
  Boxes,
  Home,
  LogOut,
  Menu,
  PackageCheck,
  PackagePlus,
  Settings,
  Target,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { GuidedTour } from "@/components/guided-tour";
import { cn } from "@/lib/utils";
import { markTourSeenAction, signOutAction } from "./actions";
import { NAV_ITEMS, type NavHref } from "./nav-items";

const ICONS: Record<NavHref, LucideIcon> = {
  "/": Home,
  "/items/intake": PackagePlus,
  "/items/delivery": PackageCheck,
  "/items": Boxes,
  "/bonus": Award,
  "/students": Users,
  "/goals": Target,
  "/reports": BarChart3,
  "/admin": Settings,
};

// Below 1280 px (phones, tablets, small laptops) the full menu does not fit in one row, so the
// bottom bar keeps the daily tasks one tap away and the rest sit behind "Menü".
const BOTTOM_BAR: NavHref[] = ["/", "/items/intake", "/items/delivery", "/students"];

function isActive(pathname: string, href: string) {
  if (href === "/") return pathname === "/";
  // "/items" must not light up on "/items/intake".
  if (href === "/items") return pathname === "/items";
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function NavBar({
  allowed,
  userName,
  badges,
  unread,
  seenTours,
}: {
  allowed: NavHref[];
  userName: string;
  badges: Partial<Record<NavHref, number>>;
  unread: number;
  seenTours: string[];
}) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const items = NAV_ITEMS.filter((item) => allowed.includes(item.href));
  const bottom = items.filter((item) => BOTTOM_BAR.includes(item.href));

  return (
    <>
      <header className="sticky top-0 z-20 border-b bg-background print:hidden">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-4 px-4">
          <Link href="/" className="font-semibold whitespace-nowrap">
            Eko-Kazanım
          </Link>
          <nav className="hidden flex-1 items-center gap-1 xl:flex">
            {items.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "rounded-md px-2.5 py-1.5 text-sm whitespace-nowrap hover:bg-muted",
                  isActive(pathname, item.href) && "bg-muted font-medium",
                )}
              >
                {item.label}
                <Count n={badges[item.href]} />
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            {/* On wide screens the full menu needs the room; the name moves to the sign-out tooltip. */}
            <span className="hidden text-sm text-muted-foreground sm:inline xl:hidden">{userName}</span>
            <GuidedTour seen={seenTours} onSeen={(key) => void markTourSeenAction(key)} />
            <Link
              href="/notifications"
              data-tour="bell"
              className={cn("relative rounded-md p-3 hover:bg-muted xl:p-2", isActive(pathname, "/notifications") && "bg-muted")}
              aria-label={unread ? `Bildirimler, ${unread} okunmamış` : "Bildirimler"}
            >
              <Bell className="size-4" />
              {unread > 0 && (
                <span className="absolute -top-0.5 -right-0.5 inline-flex min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-medium text-white">
                  {unread > 99 ? "99+" : unread}
                </span>
              )}
            </Link>
            <form action={signOutAction}>
              <button
                type="submit"
                className="rounded-md p-3 hover:bg-muted xl:p-2"
                aria-label="Çıkış yap"
                title={`Çıkış yap · ${userName}`}
              >
                <LogOut className="size-4" />
              </button>
            </form>
          </div>
        </div>
      </header>

      {menuOpen && (
        <div className="fixed inset-0 z-30 bg-background/95 p-4 xl:hidden print:hidden">
          <div className="mb-4 flex items-center justify-between">
            <span className="font-semibold">Menü</span>
            <button onClick={() => setMenuOpen(false)} className="rounded-md p-3" aria-label="Menüyü kapat">
              <X className="size-5" />
            </button>
          </div>
          <nav className="flex flex-col gap-1">
            {items.map((item) => {
              const Icon = ICONS[item.href];
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMenuOpen(false)}
                  className={cn(
                    "flex items-center gap-3 rounded-lg px-3 py-3 text-base",
                    isActive(pathname, item.href) && "bg-muted font-medium",
                  )}
                >
                  <Icon className="size-5" />
                  {item.label}
                  <Count n={badges[item.href]} />
                </Link>
              );
            })}
          </nav>
        </div>
      )}

      <nav className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-5 border-t bg-background xl:hidden print:hidden">
        {bottom.map((item) => {
          const Icon = ICONS[item.href];
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex flex-col items-center gap-0.5 py-2 text-[11px]",
                isActive(pathname, item.href) ? "text-foreground" : "text-muted-foreground",
              )}
            >
              <Icon className="size-5" />
              {item.label}
              <Count n={badges[item.href]} />
            </Link>
          );
        })}
        <button
          onClick={() => setMenuOpen(true)}
          className="col-start-5 flex flex-col items-center gap-0.5 py-2 text-[11px] text-muted-foreground"
        >
          <Menu className="size-5" />
          Menü
        </button>
      </nav>
    </>
  );
}

function Count({ n }: { n?: number }) {
  if (!n) return null;
  return (
    <span className="ml-1.5 inline-flex min-w-5 items-center justify-center rounded-full bg-destructive px-1.5 text-[10px] font-medium text-white">
      {n}
    </span>
  );
}
