import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { AuthProvider } from "@/lib/auth-context";
import { WakeBanner } from "@/lib/wake-banner";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Cheguia",
  description: "Assistente para navegar a burocracia paraguaia",
};

// viewport-fit=cover lets the chat input sit above the iPhone home
// indicator via env(safe-area-inset-bottom) instead of being letterboxed.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="es"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      {/* h-dvh, not 100vh: on iOS 100vh includes the area behind Safari's
          toolbars, which pushed the chat input off-screen. Taller pages
          (settings) scroll inside body. */}
      <body className="flex h-dvh flex-col overflow-y-auto">
        <WakeBanner />
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
