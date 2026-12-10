import type { Metadata } from "next";
import { Bricolage_Grotesque, Google_Sans_Flex, Inter } from "next/font/google";
import { Suspense } from "react";
import { PRODUCT_NAME } from "@/lib/brand";
import { SwapBars } from "@/components/SwapBars";
import { ConnectProvider } from "@/components/ConnectProvider";
import { ToastProvider } from "@/components/ToastProvider";
import { WalletProviders } from "@/components/WalletProviders";
import "./globals.css";

const bricolage = Bricolage_Grotesque({
  variable: "--font-bricolage",
  subsets: ["latin"],
  weight: ["600", "700"],
  display: "swap",
});

const googleSansFlex = Google_Sans_Flex({
  variable: "--font-google-sans-flex",
  subsets: ["latin"],
  display: "swap",
});

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: PRODUCT_NAME,
  description: "See what your Solana swaps really cost.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${bricolage.variable} ${googleSansFlex.variable} ${inter.variable}`}>
      <body className="min-h-full">
        <Suspense fallback={null}>
          <SwapBars />
        </Suspense>
        <ToastProvider>
          <WalletProviders>
            <ConnectProvider>{children}</ConnectProvider>
          </WalletProviders>
        </ToastProvider>
      </body>
    </html>
  );
}
