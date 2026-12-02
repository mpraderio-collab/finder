import type { Metadata } from "next";
import localFont from "next/font/local";
import { CartProvider } from "@/lib/cart-context";
import { WhatsAppButtonGate } from "@/components/WhatsAppButtonGate";
import { PageViewTracker } from "@/components/PageViewTracker";
import { MetaPixel } from "@/components/MetaPixel";
import { PromoBanner } from "@/components/PromoBanner";
import { TransferBanner } from "@/components/TransferBanner";
import { getBannerMessages } from "@/lib/promo-banner";
import "./globals.css";

// Tipografías propias (latin, variables): evitan descargar de Google Fonts en
// cada build, que a veces falla y tira abajo el despliegue.
const manrope = localFont({
  src: "./fonts/Manrope.woff2",
  variable: "--font-display",
  weight: "500 800",
  display: "swap",
});

const dmSans = localFont({
  src: "./fonts/DMSans.woff2",
  variable: "--font-body",
  weight: "400 700",
  display: "swap",
});

const geist = localFont({
  src: "./fonts/Geist.woff2",
  variable: "--font-geist",
  weight: "100 900",
  display: "swap",
});

const geistMono = localFont({
  src: "./fonts/GeistMono.woff2",
  variable: "--font-geist-mono",
  weight: "100 900",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Finder — Iluminación moderna para tu casa",
  description:
    "Finder importa luces modernas para leer, trabajar y ambientar tu casa: lámparas de lectura, luces RGB con sensor de movimiento y luces de escritorio magnéticas.",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const bannerMessages = await getBannerMessages();
  return (
    <html
      lang="es"
      className={`${manrope.variable} ${dmSans.variable} ${geist.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-bg text-ink">
        <MetaPixel />
        <PromoBanner messages={bannerMessages} />
        <TransferBanner />
        <CartProvider>{children}</CartProvider>
        <WhatsAppButtonGate />
        <PageViewTracker />
      </body>
    </html>
  );
}
