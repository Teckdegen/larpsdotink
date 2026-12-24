import type { Metadata } from "next";
import { Nunito } from "next/font/google";
import "./globals.css";
import { Header } from "@/components/Header";
import { Backdrop } from "@/components/Backdrop";
import { siteUrl } from "@/lib/site";

const body = Nunito({ subsets: ["latin"], variable: "--font-body" });

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: "larps.ink · the larp check for Ink",
  description: "Check any token on Ink before you buy: holders, dev rug history across chains, funding traces, snipers, GitHub.",
  openGraph: { siteName: "larps.ink", type: "website", description: "Paste an Ink token or dev wallet: past rugs, funding trail, snipers, who profited, and a score out of 100." },
  twitter: { card: "summary_large_image" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={body.variable}>
      <body className="min-h-screen">
        <Backdrop />
        <Header />
        <main className="relative z-10">{children}</main>
      </body>
    </html>
  );
}
