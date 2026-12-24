"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";
import type { TrendingToken } from "@/lib/query";
import { Big, Pulse } from "./Big";
import { Avatar, money } from "./Uni";

let cached: { at: number; tokens: TrendingToken[] } | undefined;
const FRESH = 110_000;

/** The live list: undefined while loading, empty when it can't be read after a few tries. */
export function useTrending() {
  const [tokens, setTokens] = useState<TrendingToken[] | undefined>(cached?.tokens);
  useEffect(() => {
    let on = true;
    let busy = false;
    let misses = 0;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const load = async () => {
      if (cached) setTokens(cached.tokens);
      // a background tab still gets its first list, it only skips the refreshes
      if (busy || (cached && (document.hidden || Date.now() - cached.at < FRESH))) return;
      busy = true;
      clearTimeout(retry);
      try {
        const r = await (await fetch("/api/trending", { signal: AbortSignal.timeout(20_000) })).json();
        if (!r.tokens?.length) throw new Error("empty");
        cached = { at: Date.now(), tokens: r.tokens };
        misses = 0;
        if (on) setTokens(r.tokens);
      } catch {
        if (!on) return;
        misses++;
        if (misses >= 3) setTokens((t) => t ?? []);
        retry = setTimeout(load, Math.min(60_000, 3_000 * misses));
      } finally {
        busy = false;
      }
    };
    load();
    const timer = setInterval(load, 120_000);
    document.addEventListener("visibilitychange", load);
    return () => {
      on = false;
      clearInterval(timer);
      clearTimeout(retry);
      document.removeEventListener("visibilitychange", load);
    };
  }, []);
  return tokens;
}

const pct = (n?: number) => (n === undefined ? "–" : `${n > 0 ? "+" : ""}${Math.abs(n) >= 100 ? Math.round(n).toLocaleString("en-US") : n.toFixed(1)}%`);

const LOOK = [
  { bg: "#0c0f14", fg: "#ffffff", line: "#5b9bff" },
  { bg: "#ffffff", fg: "#0c0f14", line: "#1d63ed" },
  { bg: "#1d63ed", fg: "#ffffff", line: "#ffffff" },
  { bg: "#ffd84d", fg: "#0c0f14", line: "#0c0f14" },
  { bg: "#ff8f7d", fg: "#0c0f14", line: "#0c0f14" },
];

/** Price 24h, 6h and 1h ago and now, worked back from the changes. */
function Trace({ c, color }: { c: TrendingToken["change"]; color: string }) {
  const back = (p?: number) => (p === undefined || p <= -100 ? undefined : 1 / (1 + p / 100));
  const pts = ([[0, back(c.h24)], [18, back(c.h6)], [23, back(c.h1)], [24, 1]] as [number, number | undefined][]).filter((x): x is [number, number] => x[1] !== undefined);
  if (pts.length < 3) return null;
  const lo = Math.min(...pts.map((p) => p[1]));
  const hi = Math.max(...pts.map((p) => p[1]));
  const at = pts.map(([x, y]) => [8 + (x / 24) * 214, 56 - ((y - lo) / (hi - lo || 1)) * 46]);
  const end = at[at.length - 1];
  return (
    <svg viewBox="0 0 240 66" className="block w-full" aria-hidden>
      <path d={`M${at.map((p) => p.map((v) => v.toFixed(1)).join(" ")).join("L")}`} fill="none" stroke={color} strokeWidth="6" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={end[0]} cy={end[1]} r="9" fill={color} />
    </svg>
  );
}

/** Trending on Ink: a row of cards, each one opens its scan. */
export function Trending() {
  const tokens = useTrending();
  const row = useRef<HTMLDivElement>(null);
  if (tokens && !tokens.length) return null;
  const move = (d: number) => row.current?.scrollBy({ left: d * 572, behavior: "smooth" });
  return (
    <section id="trending" className="pt-28 sm:pt-44">
      <Big>
        Trending <Pulse /> on Ink
      </Big>
      <div className="mx-auto mt-12 max-w-[1200px] sm:mt-20 sm:px-6">
        <div ref={row} className="no-scrollbar flex snap-x scroll-pl-4 gap-4 overflow-x-auto px-4 sm:scroll-pl-0 sm:rounded-[28px] sm:px-0">
          {(tokens ?? Array.from({ length: 5 }, () => undefined)).map((t, i) => {
            if (!t) return <div key={i} className="h-[400px] w-[270px] shrink-0 animate-pulse rounded-[28px] bg-[#fff]/50" />;
            const k = LOOK[i % LOOK.length];
            return (
              <Link key={t.address} href={`/token/ink/${t.address}`} className="group flex h-[400px] w-[270px] shrink-0 snap-start flex-col rounded-[28px] p-7" style={{ background: k.bg, color: k.fg }}>
                <span className="flex items-center gap-3.5">
                  <span className="transition duration-300 group-hover:-rotate-12 group-hover:scale-110">
                    <Avatar src={t.image} name={t.symbol} seed={t.address} size={64} />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-[24px] font-bold leading-tight tracking-[-0.03em]">${t.symbol}</span>
                    <span className="block truncate text-[15px] opacity-70">{t.name}</span>
                  </span>
                </span>
                <span className="mt-auto block">
                  <Trace c={t.change} color={k.line} />
                </span>
                <span className="mt-6 block text-[46px] font-semibold leading-none tracking-[-0.05em]">{pct(t.change.h24)}</span>
                <span className="mt-3 flex justify-between text-[15px] font-semibold">
                  <span>{money(t.marketCap)} cap</span>
                  <span className="opacity-70">{money(t.volume24h)} vol</span>
                </span>
              </Link>
            );
          })}
        </div>
        <div className="mt-6 flex justify-end gap-2 px-4 sm:px-0">
          {[-1, 1].map((d) => (
            <button key={d} onClick={() => move(d)} aria-label={d < 0 ? "Back" : "More tokens"} className="flex h-12 w-12 items-center justify-center rounded-full bg-[#fff] transition hover:bg-[#0c0f14] hover:text-[#fff]">
              {d < 0 ? <ArrowLeft size={20} /> : <ArrowRight size={20} />}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}

/** The same list as small chips, for the search window. */
export function TrendingChips() {
  const tokens = useTrending();
  if (!tokens?.length) return null;
  return (
    <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
      <span className="mr-1 text-[14px] font-semibold">Trending</span>
      {tokens.slice(0, 6).map((t) => (
        <Link key={t.address} href={`/token/ink/${t.address}`} className="pill h-10 gap-2 pl-1.5 pr-3.5 text-[14px]">
          <Avatar src={t.image} name={t.symbol} seed={t.address} size={28} /> ${t.symbol}
        </Link>
      ))}
    </div>
  );
}
