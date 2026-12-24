"use client";
import Link from "next/link";
import type { Coverage, SameTicker, TokenReport } from "@/lib/types";
import { ago, shortAddr } from "@/lib/format";
import { Avatar, money } from "./Uni";

const list = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/** Says plainly when some checks couldn't be read, so nobody trusts a thin score. */
export function IncompleteNote({ c, running, onRetry }: { c?: Coverage; running: boolean; onRetry: () => void }) {
  if (!c?.missing.length) return null;
  return (
    <div className="glass flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl px-4 py-3 font-sans text-[13.5px]">
      <p className="min-w-0 flex-1 basis-[260px] leading-snug">
        <span className="font-semibold text-[#a85b00]">Incomplete scan.</span>{" "}
        <span className="text-[var(--muted)]">Couldn&apos;t read {list(c.missing)}, so the real score could be lower.</span>
      </p>
      <button onClick={onRetry} disabled={running} className="h-8 shrink-0 rounded-full bg-[#1d63ed] text-[#fff] px-4 text-[13px] font-semibold transition hover:brightness-110 disabled:opacity-50">
        {running ? "Scanning…" : "Try again"}
      </button>
    </div>
  );
}

const TONE = { red: "bg-[#d6281b]", green: "bg-[#14804a]", plain: "bg-white/50" };

export function SinceLast({ since }: { since: TokenReport["since"] }) {
  if (!since?.changes.length) return null;
  return (
    <section>
      <h2 className="font-sans text-[24px] font-bold tracking-[-0.035em]">
        Since your last scan <span className="text-[13px] font-normal tracking-normal text-[var(--muted)]">{ago(since.at)}</span>
      </h2>
      <ul className="glass mt-3 rounded-2xl p-5 sm:p-6">
        {since.changes.map((c) => (
          <li key={c.text} className="mb-3 flex gap-3 font-sans text-[15px] leading-snug last:mb-0">
            <span className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${TONE[c.tone]}`} />
            <span className="min-w-0 break-words">{c.text}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function SameTickerList({ s, symbol }: { s?: SameTicker; symbol: string }) {
  if (!s?.count) return null;
  return (
    <section>
      <h2 className="font-sans text-[24px] font-bold tracking-[-0.035em]">Other ${symbol.replace(/^\$+/, "")} tokens</h2>
      <p className="mt-1 font-sans text-[13px] text-[var(--muted)]">
        {s.count}
        {s.capped ? "+" : ""} more on Ink with this ticker. Check the address before you buy.
      </p>
      <div className="glass mt-3 rounded-2xl px-5 py-2 sm:px-6">
        {s.top.map((t) => {
          const row = (
            <>
              <Avatar src={t.image} name={t.symbol} seed={t.address} size={32} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[14px] font-semibold">{t.name}</span>
                <span className="block text-[12px] text-[var(--muted)]">
                  {shortAddr(t.address)} · {ago(t.deployedAt)}
                  {t.sameDev && <span className="text-[#d6281b]"> · same dev</span>}
                </span>
              </span>
              <span className="shrink-0 text-[13.5px]">{money(t.marketCap)}</span>
            </>
          );
          const cls = "flex min-w-0 items-center gap-3 py-2.5 font-sans transition hover:opacity-70";
          return (
            <Link key={t.address} href={`/token/${t.chain ?? "ink"}/${t.address}`} className={cls}>
              {row}
            </Link>
          );
        })}
      </div>
    </section>
  );
}
