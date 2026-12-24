import type { ReactNode } from "react";
import { siteHost } from "@/lib/site";
import { markSvg } from "@/lib/logo";
import { traceLine } from "@/lib/trace-line";

// Shared frame for the link preview images (rendered by next/og, so inline styles only).
export const OG_SIZE = { width: 1200, height: 630 };

const mark = markSvg();
export const markSrc = `data:image/svg+xml;base64,${Buffer.from(mark).toString("base64")}`;

const strip = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 170"><rect width="1200" height="170" fill="#fff"/>${Array.from({ length: 43 }, (_, i) => `<path d="M${i * 28} 0V170" stroke="#1d63ed" stroke-opacity="${i % 5 ? 0.09 : 0.22}"/>`).join("")}<path d="${traceLine(1, 1200, 170)}" fill="none" stroke="#1d63ed" stroke-width="5" stroke-linejoin="round"/></svg>`;
const stripSrc = `data:image/svg+xml;base64,${Buffer.from(strip).toString("base64")}`;

export function OgFrame({ children }: { children: ReactNode }) {
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: "#c4dcff", fontFamily: "sans-serif", color: "#0c0f14" }}>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", height: 452 }}>{children}</div>
      <div style={{ display: "flex", position: "relative", height: 178, borderTop: "4px solid #0c0f14", borderBottom: "4px solid #0c0f14" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={stripSrc} width={1200} height={170} alt="" />
        <div style={{ position: "absolute", right: 40, top: 52, display: "flex", padding: "12px 28px", borderRadius: 999, background: "#0c0f14", color: "#fff", fontSize: 30, fontWeight: 600 }}>{siteHost()}</div>
      </div>
    </div>
  );
}

/** The general card: what the site is. */
export function OgHome() {
  return (
    <OgFrame>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={markSrc} width={92} height={92} alt="" />
      <div style={{ marginTop: 18, fontSize: 104, fontWeight: 700, letterSpacing: -3 }}>Is it a larp?</div>
      <div style={{ marginTop: 14, fontSize: 34, color: "#0c0f14" }}>The lie detector for tokens on Ink.</div>
    </OgFrame>
  );
}
