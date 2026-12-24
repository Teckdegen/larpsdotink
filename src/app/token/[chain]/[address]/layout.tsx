import type { Metadata } from "next";
import { tokenPreview } from "@/lib/preview";

export async function generateMetadata({ params }: { params: Promise<{ chain: string; address: string }> }): Promise<Metadata> {
  const { address } = await params;
  const t = await tokenPreview(address);
  if (!t) return {};
  const title = `Is ${t.symbol} a larp?`;
  const description = `${t.name} on larps.ink: the dev's past launches, who funded them, snipers, who took profit, and a score out of 100.`;
  return { title: `${title} · larps.ink`, description, openGraph: { siteName: "larps.ink", type: "website", title, description }, twitter: { card: "summary_large_image", title, description } };
}

export default function TokenLayout({ children }: { children: React.ReactNode }) {
  return children;
}
