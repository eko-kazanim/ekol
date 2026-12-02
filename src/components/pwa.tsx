"use client";

import { WifiOff } from "lucide-react";
import { useEffect, useSyncExternalStore } from "react";

// Production only: in development the worker would serve stale build files over hot reload.
export function ServiceWorkerRegistration() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {});
  }, []);
  return null;
}

function subscribe(onChange: () => void) {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

/** FA §7.4: the connection state is always visible; nothing is saved while offline. */
export function ConnectionBanner() {
  const online = useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );
  if (online) return null;
  return (
    <div role="alert" className="flex items-center justify-center gap-2 bg-destructive px-4 py-2 text-sm font-medium text-white print:hidden">
      <WifiOff className="size-4" />
      İnternet bağlantısı yok. Bağlantı gelene kadar işlemler kaydedilmez.
    </div>
  );
}
