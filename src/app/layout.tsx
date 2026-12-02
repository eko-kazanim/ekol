import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { ConnectionBanner, ServiceWorkerRegistration } from "@/components/pwa";
import "./globals.css";

// latin-ext carries Turkish letters (ğ, ş, İ, ı).
const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin", "latin-ext"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin", "latin-ext"],
});

export const metadata: Metadata = {
  title: "Eko-Kazanım Merkezi",
  description: "Muhsin Yazıcıoğlu İlkokulu – EKO-KÜLTÜR",
  icons: { icon: "/icons/icon.svg", apple: "/icons/apple-touch-icon.png" },
  // Opens full screen when added to the iPhone home screen.
  appleWebApp: { capable: true, title: "Eko-Kazanım", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: "#15803d",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="tr"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <ConnectionBanner />
        {children}
        <ServiceWorkerRegistration />
      </body>
    </html>
  );
}
