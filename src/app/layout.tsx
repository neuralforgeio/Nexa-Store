import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans, Geist_Mono } from "next/font/google";
import "./globals.css";
import { Toaster } from "@/components/ui/sonner";
import { ThemeProvider } from "@/components/theme-provider";
import { APP_NAME, APP_VERSION } from "@/lib/version";

const jakartaSans = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: `${APP_NAME} · Top Up Game via WhatsApp`,
    template: `%s · ${APP_NAME}`,
  },
  description:
    "Top up Valorant, PUBG, Genshin Impact, Mobile Legends, dan game lain di Nexa Store. Pilih nominal, isi data akun, pesan langsung via WhatsApp.",
  keywords: [
    "top up game",
    "nexa store",
    "valorant points",
    "pubg uc",
    "mobile legends diamonds",
    "top up murah",
  ],
  openGraph: {
    title: `${APP_NAME} · Top Up Game via WhatsApp`,
    description:
      "Pilih game, pilih nominal, pesan via WhatsApp. Harga tampil adalah harga akhir.",
    siteName: APP_NAME,
    type: "website",
  },
  // v1.21.0: PWA — manifest (installable + syarat push iOS 16.4+) dan ikon.
  // v1.22.3: favicon di-cache browser secara agresif — query ?v memaksa
  // pengambilan ulang setiap rilis (memperbaiki ikon Z scaffold yang nyangkut).
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: `/logo.svg?v=${APP_VERSION}`, type: "image/svg+xml" },
      { url: `/logo.png?v=${APP_VERSION}`, sizes: "256x256", type: "image/png" },
    ],
    apple: [{ url: "/logo.png", sizes: "256x256", type: "image/png" }],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: APP_NAME,
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0a0e1a",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id" className="dark" suppressHydrationWarning>
      <body
        className={`${jakartaSans.variable} ${geistMono.variable} font-sans antialiased bg-background text-foreground`}
        data-app-version={APP_VERSION}
      >
        <ThemeProvider attribute="class" defaultTheme="dark" enableSystem={false} disableTransitionOnChange>
          {children}
          <Toaster position="top-center" richColors />
        </ThemeProvider>
      </body>
    </html>
  );
}
