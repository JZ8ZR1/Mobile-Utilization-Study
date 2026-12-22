import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const basePath = process.env.NEXT_PUBLIC_BASE_PATH || "";

export const metadata: Metadata = {
  title: "UtilTrack — Mobile Utilization Study",
  description:
    "Mobile-first utilization and time study tracker with one-tap stop timing, reason logging, live task summaries, and Excel export.",
  applicationName: "UtilTrack",
  icons: {
    icon: `${basePath}/icon-512.png`,
    apple: `${basePath}/icon-512.png`,
  },
  appleWebApp: {
    capable: true,
    title: "UtilTrack",
    statusBarStyle: "default",
  },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  themeColor: "#0a0a0a",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-muted/30 text-foreground">
        {children}
      </body>
    </html>
  );
}
