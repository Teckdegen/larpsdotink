"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { TrendingToken } from "@/lib/query";
import { Avatar, money } from "./Uni";

let cached: { at: number; tokens: TrendingToken[] } | undefined;

/** The live list: undefined while loading, empty when it can't be read. */
export function useTrending() {
  const [tokens, setTokens] = useState<TrendingToken[] | undefined>(cached?.tokens);
  useEffect(() => {
    let on = true;
    const load = async () => {
      if (document.hidden || (cached && Date.now() - cached.at < 110_000)) return;
      try {
        const r = await (await fetch("/api/trending")).json();
        if (!r.tokens) throw new Error();
        cached = { at: Date.now(), tokens: r.tokens };
        if (on) setTokens(r.tokens);
      } catch {
        if (on) setTokens((t) => t ?? []);
      }
    };
    load();
    const timer = setInterval(load, 120_000);
    return () => {
      on = false;
      clearInterval(timer);
    };
  }, []);
  return tokens;
}

const pct = (n?: number) => (n === undefined ? "–" : `${n > 0 ? "+" : ""}${Math.abs(n) >= 100 ? Math.round(n).toLocaleString("en-US") : n.toFixed(1)}%`);
const tone = (n?: number) => (n === undefined || n === 0 ? "text-[var(--muted)]" : n > 0 ? "text-[#14804a]" : "text-[#d6281b]");

/** Price 24h, 6h and 1h ago and now, worked back from the changes. */
function Trace({ c }: { c: TrendingToken["change"] }) {
  const back = (p?: number) => (p === undefined || p <= -100 ? undefined : 1 / (1 + p / 100));
  const pts = ([[0, back(c.h24)], [18, back(c.h6)], [23, back(c.h1)], [24, 1]] as [number, number | undefined][]).filter((x): x is [number, number] => x[1] !== undefined);
  if (pts.length < 3) return <span />;
  const lo = Math.min(...pts.map((p) => p[1]));
  const hi = Math.max(...pts.map((p) => p[1]));
  const at = pts.map(([x, y]) => [4 + (x / 24) * 104, 32 - ((y - lo) / (hi - lo || 1)) * 26]);
  const end = at[at.length - 1];
  return (
    <svg viewBox="0 0 116 38" width="116" height="38" aria-hidden>
      <path d={`M${at.map((p) => p.map((v) => v.toFixed(1)).join(" ")).join("L")}`} fill="none" stroke={(c.h24 ?? 0) >= 0 ? "#1d63ed" : "#e0331f"} strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={end[0]} cy={end[1]} r="4.500" fill="#0c0f14" />
    </svg>
  );
}

/** Trending on Ink: every row opens its lie detector test. */
export function Trending() {
  const tokens = useTrending();
  if (tokens && !tokens.length) return null;
  return (
    <section className="pt-14 sm:pt-20">
      <div className="mx-auto max-w-[1040px] px-4 pb-8 sm:px-6 sm:pb-12">
        <h2 className="text-[44px] font-extrabold leading-[0.95] tracking-[-0.055em] sm:text-[60px]">Next in the chair.</h2>
        <p className="mt-3 text-[17px] font-semibold text-[#364254] sm:text-[20px]">Trending on Ink right now</p>
      </div>
      <div className="strip">
        {(tokens ?? Array.from({ length: 8 }, () => undefined)).map((t, i) => (
          <div key={t?.address ?? i} className={i ? "border-t border-[#0c0f14]/12" : ""}>
            {t ? (
              <Link href={`/token/ink/${t.address}`} className="group block transition hover:bg-[#edf4ff]">
                <div className="mx-auto grid h-[76px] max-w-[1040px] grid-cols-[22px_minmax(0,1fr)_auto] items-center gap-3 px-4 sm:grid-cols-[26px_minmax(0,1fr)_84px_92px] sm:gap-5 lg:grid-cols-[26px_minmax(0,1fr)_116px_96px_96px_84px_92px] sm:px-6">
                  <span className="text-[16px] font-extrabold tabular-nums sm:text-[20px]">{i + 1}</span>
                  <span className="flex min-w-0 items-center gap-3">
                    <Avatar src={t.image} name={t.symbol} seed={t.address} size={42} />
                    <span className="min-w-0">
                      <span className="block truncate text-[17px] font-extrabold leading-tight tracking-[-0.02em]">${t.symbol}</span>
                      <span className="block truncate text-[13.5px] text-[var(--muted)]">{t.name}</span>
                    </span>
                  </span>
                  <span className="hidden lg:block"><Trace c={t.change} /></span>
                  <span className="hidden text-right lg:block">
                    <span className="block text-[16px] font-bold leading-tight">{money(t.marketCap)}</span>
                    <span className="block text-[12.5px] text-[var(--muted)]">market cap</span>
                  </span>
                  <span className="hidden text-right lg:block">
                    <span className="block text-[16px] font-bold leading-tight">{money(t.volume24h)}</span>
                    <span className="block text-[12.5px] text-[var(--muted)]">24h volume</span>
                  </span>
                  <span className="text-right">
                    <span className="block text-[16px] font-bold leading-tight lg:hidden">{money(t.marketCap)}</span>
                    <span className={`block text-[14px] font-bold tabular-nums sm:text-[16px] ${tone(t.change.h24)}`}>{pct(t.change.h24)}</span>
                  </span>
                  <span className="hidden h-10 items-center justify-center rounded-full bg-[#0c0f14] text-[14px] font-bold text-[#fff] transition group-hover:bg-[#1d63ed] sm:flex">Test it</span>
                </div>
              </Link>
            ) : (
              <div className="mx-auto flex h-[76px] max-w-[1040px] items-center gap-5 px-4 sm:px-6">
                <span className="h-[42px] w-[42px] shrink-0 animate-pulse rounded-full bg-[#e8eef8]" />
                <span className="h-4 w-40 animate-pulse rounded-full bg-[#e8eef8]" />
              </div>
            )}
          </div>
        ))}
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
