import type { Metadata } from "next";
import { Fraunces, Sora } from "next/font/google";
import "./globals.css";

const fraunces = Fraunces({
  variable: "--font-fraunces",
  subsets: ["latin"],
  display: "swap",
});

const sora = Sora({
  variable: "--font-sora",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "GiftGuru360 — Gift ideas in plain English",
  description:
    "Describe who you’re shopping for. GiftGuru360 turns natural-language requests into concrete gift ideas.",
  applicationName: "GiftGuru360",
  metadataBase: new URL("https://giftguru360.com"),
  openGraph: {
    title: "GiftGuru360",
    description: "Natural-language gift ideas for phones and laptops.",
    url: "https://giftguru360.com",
    siteName: "GiftGuru360",
    type: "website",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${fraunces.variable} ${sora.variable} h-full`}>
      <body className="min-h-full flex flex-col font-sans antialiased">{children}</body>
    </html>
  );
}
