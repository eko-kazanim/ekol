import type { Action } from "@/lib/policy";

// FA §7.1 menu. Visibility is decided by the policy module, never here.
export const NAV_ITEMS = [
  { href: "/", label: "Ana Sayfa", action: null },
  { href: "/items/intake", label: "Ürün Girişi", action: { type: "item.work" } },
  { href: "/items/delivery", label: "Ürün Teslimi", action: { type: "item.work" } },
  { href: "/items", label: "Ürünler", action: { type: "item.work" } },
  { href: "/bonus", label: "Bonus Puan", action: { type: "bonus.view" } },
  { href: "/students", label: "Öğrenciler", action: { type: "student.view" } },
  { href: "/goals", label: "Hedefler", action: { type: "report.view" } },
  { href: "/reports", label: "Raporlar", action: { type: "report.view" } },
  { href: "/admin", label: "Yönetim", action: { type: "user.manage" } },
] as const satisfies readonly { href: string; label: string; action: Action | null }[];

export type NavHref = (typeof NAV_ITEMS)[number]["href"];
