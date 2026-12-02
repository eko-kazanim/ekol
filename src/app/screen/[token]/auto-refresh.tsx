"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

// AD-20: the screen polls every 10 seconds; new intakes, deliveries and bonuses appear within that.
const REFRESH_MS = 10_000;

export function AutoRefresh() {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => router.refresh(), REFRESH_MS);
    return () => clearInterval(timer);
  }, [router]);
  return null;
}
