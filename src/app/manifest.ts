import type { MetadataRoute } from "next";

// NFR-UX-03 / AD-08: installable from the browser; no native app.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Eko-Kazanım Merkezi",
    short_name: "Eko-Kazanım",
    description: "Muhsin Yazıcıoğlu İlkokulu – EKO-KÜLTÜR",
    lang: "tr",
    start_url: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#15803d",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
