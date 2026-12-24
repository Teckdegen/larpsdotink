"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Search } from "lucide-react";
import { ago, shortAddr } from "@/lib/format";
import { parseQuery, type SearchHit } from "@/lib/query";
import { getHistory, type HistoryEntry } from "@/lib/store";
import { Avatar, money } from "./Uni";
import { Spinner } from "./ui";

/** One glass box: paste an address or link, or type a ticker and pick. Recent scans sit underneath. */
export function GlassSearch({ dark }: { dark?: boolean }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string>();
  const [recent, setRecent] = useState<HistoryEntry[]>([]);
  const [hits, setHits] = useState<{ q: string; tokens: SearchHit[] }>();
  const box = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    getHistory().then((h) => setRecent(h.filter((x) => x.kind === "token").slice(0, 8)));
  }, []);

  const parsed = parseQuery(q);
  const ticker = parsed.kind === "ticker" ? parsed.text : "";
  const shown = ticker && hits?.q === ticker ? hits.tokens : undefined;

  // tickers: look them up while typing
  useEffect(() => {
    if (!ticker) return;
    const ctrl = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const r = await (await fetch(`/api/search?q=${encodeURIComponent(ticker)}`, { signal: ctrl.signal })).json();
        if (r.error) throw new Error(r.error);
        const tokens: SearchHit[] = r.tokens;
        setHits({ q: ticker, tokens });
      } catch (e) {
        if ((e as Error).name !== "AbortError") setErr((e as Error).message);
      }
    }, 300);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [ticker]);

  async function go(raw: string) {
    const p = parseQuery(raw);
    if (p.kind === "ticker") {
      // never guess between tokens that share a ticker
      const exact = shown?.filter((t) => t.exact) ?? [];
      if (exact.length === 1) router.push(`/token/${exact[0].chain}/${exact[0].address}`);
      else if (shown?.length) setErr("Pick one below");
      return;
    }
    if (p.kind === "none") {
      setErr(raw.trim() ? "Not an address or ticker" : undefined);
      box.current?.focus();
      return;
    }
    setErr(undefined);
    setBusy(true);
    try {
      const res = await fetch(`/api/resolve?q=${encodeURIComponent(p.kind === "pool" ? `dexscreener.com/${p.chain}/${p.id}` : p.address)}`);
      const r = await res.json();
      if (r.error) throw new Error(r.error);
      router.push(r.kind === "token" ? `/token/${r.chain}/${r.address}` : `/address/${r.chain}/${r.address}`);
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="w-full">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          go(q);
        }}
        className="relative flex items-center gap-2 rounded-full bg-[#fff] p-2 pl-6 text-left shadow-[0_1px_2px_rgba(12,15,20,.06),0_16px_40px_-14px_rgba(40,80,140,.28)]"
      >
        <textarea
          ref={box}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setErr(undefined);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              go(q);
            }
          }}
          rows={1}
          placeholder="Token, $ticker or wallet"
          spellCheck={false}
          autoFocus
          className="block w-full resize-none bg-transparent font-sans text-[16px] leading-snug text-white outline-none placeholder:text-[#787d85] sm:text-[18px]"
        />
        <div className="flex shrink-0 items-center">
          <div className="flex items-center gap-3">
            <button
              type="submit"
              disabled={busy}
              aria-label="Scan"
              className="flex h-12 w-12 items-center justify-center rounded-full bg-[#1d63ed] text-[#fff] shadow-[0_6px_18px_-6px_rgba(29,99,237,.6)] transition hover:bg-[#1553d0] active:scale-[0.98] disabled:opacity-70 sm:w-[116px]"
            >
              {busy ? <Spinner size={16} /> : <><Search size={18} className="sm:hidden" /><span className="hidden font-sans text-[16px] font-bold sm:inline">Check it</span></>}
            </button>
          </div>
        </div>
      </form>
      {err && <p role="alert" className="pill mx-auto mt-3 px-4 py-2 font-sans text-[13.5px] text-[#d6281b]">{err}</p>}
      {ticker && (
        <div className="glass mt-3 max-h-[46vh] overflow-y-auto rounded-2xl p-2 text-left text-[#0c0f14]">
          {!shown ? (
            <div className="flex items-center gap-2.5 px-3 py-3 font-sans text-[13.5px] text-[var(--muted)]">
              {!err && <Spinner size={13} />} {err ? "No results" : "Searching…"}
            </div>
          ) : !shown.length ? (
            <div className="px-3 py-3 font-sans text-[13.5px] text-[var(--muted)]">No Ink token found for &quot;{ticker}&quot;</div>
          ) : (
            shown.map((t) => (
              <button key={t.address} onClick={() => router.push(`/token/${t.chain}/${t.address}`)} className="flex w-full min-w-0 items-center gap-3 rounded-2xl px-3 py-2 text-left font-sans transition hover:bg-white/[0.08]">
                <Avatar src={t.image} name={t.symbol} seed={t.address} size={32} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-medium">
                    {t.name} <span className="font-normal text-[var(--muted)]">${t.symbol.replace(/^\$+/, "")}</span>
                  </span>
                  <span className="block text-[12px] text-[var(--muted)]">
                    {shortAddr(t.address)} · {ago(t.deployedAt)}
                  </span>
                </span>
                <span className="shrink-0 text-[13.5px]">{money(t.marketCap)}</span>
              </button>
            ))
          )}
        </div>
      )}
      {!ticker && recent.length > 0 && (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
          <span className={`mr-1 font-sans text-[14px] font-semibold ${dark ? "text-[#fff]" : ""}`}>Recent</span>
          {recent.map((r) => (
            <button
              key={r.address}
              onClick={() => router.push(`/token/${r.chain}/${r.address}`)}
              title={`${r.name ?? ""} ${r.symbol ? `$${r.symbol}` : r.address}`.trim()}
              aria-label={`Open ${r.symbol ? `$${r.symbol}` : r.address}`}
              className="flex rounded-full bg-[#fff] p-[3px] shadow-[0_4px_14px_-4px_rgba(12,15,20,.2)] transition hover:-translate-y-0.5"
            >
              <Avatar src={r.image} name={r.symbol || r.name || r.address} seed={r.address} size={34} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
