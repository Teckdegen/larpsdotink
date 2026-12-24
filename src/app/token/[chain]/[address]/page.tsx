"use client";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { AtSign, ExternalLink, LineChart, ScanSearch } from "lucide-react";
import { IncompleteNote, SameTickerList, SinceLast } from "@/components/ScanNotes";
import { ShareMenu } from "@/components/Share";
import { AlertButton, AlertFeed, useSellAlerts } from "@/components/SellAlerts";
import { ExitCheck } from "@/components/ExitCheck";
import { CheckPanel, LinkChips, PriceChart, ScoreCard, StatRow, TextTabs, TokenHero, XLogo, VolumeSplit, money, profit } from "@/components/Uni";
import { BubbleMap } from "@/components/BubbleMap";
import { Findings, FlowView, TradersView, NetworkView, HoldersTable, LaunchesTable, SolanaView, StepLog, TechView, TraceView } from "@/components/sections";
import { Addr, Badge, Box, ChainBadge, CopyButton, KV, Row, Stat } from "@/components/ui";
import { chainByKey, explorerToken } from "@/lib/chains";
import { changes, keepSaved } from "@/lib/diff";
import { ago, shortAddr, signedPct, usd } from "@/lib/format";
import { addHistory, flagWallet, isStale, loadReport, saveReport } from "@/lib/store";
import type { TokenReport } from "@/lib/types";
import { useScan } from "@/lib/useScan";

type Tab = "overview" | "findings" | "holders" | "map" | "trading" | "dev" | "trace" | "tech" | "launch" | "log";

const VERDICT_LINE: Record<string, string> = {
  "LOOKS LEGIT": "Looks legit.",
  MIXED: "Mixed signals.",
  SKETCHY: "Sketchy.",
  "LIKELY RUG": "Likely a rug.",
};

/** A dev who sold without making money still sold: say so instead of a bare "none". */
function insiderText(t: NonNullable<TokenReport["traders"]>) {
  return t.insiderProfit <= 0 && (t.devSold ?? 0) >= 1 ? `none, dev sold ${money(t.devSold)}` : profit(t.insiderProfit);
}

/** "basescan.org" -> "Basescan", "etherscan.io" -> "Etherscan" */
function explorerName(href: string) {
  try {
    const h = new URL(href).hostname.replace(/^www\./, "").split(".")[0];
    return h.charAt(0).toUpperCase() + h.slice(1);
  } catch {
    return "Explorer";
  }
}

export default function TokenPage() {
  const { chain, address } = useParams<{ chain: string; address: string }>();
  return <ScanPage chain={chain} address={address} />;
}

function ScanPage({ chain, address }: { chain: string; address: string }) {
  const [report, setReport] = useState<TokenReport>();
  const [loaded, setLoaded] = useState(false);
  const [tab, setTab] = useState<Tab>("holders");
  const [kept, setKept] = useState(false);
  const [autoFlagged, setAutoFlagged] = useState<string>();
  const { run, steps, running, error } = useScan<TokenReport>("token");
  const alerts = useSellAlerts(report);

  const scan = useCallback(async () => {
    const prev = await loadReport<TokenReport>("token", chain, address);
    const r = await run(address, chain);
    if (!r) return;
    // a refresh that read less than the scan we already have would only make the score wrong
    if (prev && keepSaved(prev, r)) {
      setReport(prev);
      setKept(true);
      return;
    }
    setKept(false);
    if (prev) {
      const c = changes(prev, r);
      if (c.length) r.since = { at: prev.scannedAt, changes: c };
    }
    setReport(r);
    setTab((cur) => (cur === "log" ? "holders" : cur));
    await saveReport("token", r.token.chain, r.token.address, r);
    await addHistory({
      kind: "token",
      chain: r.token.chain,
      address: r.token.address,
      name: r.token.name,
      symbol: r.token.symbol,
      image: r.token.image,
      verdict: r.scores.verdict,
      total: r.scores.total,
      holdersLabel: r.scores.holdersLabel,
      devLabel: r.scores.devLabel,
      techLabel: r.scores.techLabel,
      marketCap: r.token.market.marketCap,
      at: r.scannedAt,
    });
    // Grow the local rugger list: a dev with a serial-rug record gets flagged automatically.
    if (r.dev && r.scores.devLabel === "RUGGER" && r.launches && r.launches.rugged + r.launches.dead >= 3) {
      const added = await flagWallet(r.dev.primary, `serial launcher: ${r.launches.rugged + r.launches.dead}/${r.launches.analysed} rugged or dead ($${r.token.symbol})`, "auto");
      if (added) setAutoFlagged(r.dev.primary);
    }
  }, [address, chain, run]);

  useEffect(() => {
    let cancelled = false;
    loadReport<TokenReport>("token", chain, address).then(async (r) => {
      if (cancelled) return;
      setLoaded(true);
      if (r) setReport(r);
      // no rescan button: saved reports refresh when 15+ min old or when the server's keys/engine changed
      if (await isStale(r)) {
        if (!cancelled) scan();
      }
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chain, address]);

  const c = chainByKey(chain);
  const t = report?.token;
  const s = report?.scores;
  const failed = !running && !report && error;

  const go = (id: Tab) => {
    setTab(id);
    requestAnimationFrame(() => document.getElementById("details")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };
  const reds = report?.findings.filter((f) => f.severity === "red").length ?? 0;
  const candles = report?.traders?.chart?.candles ?? [];
  const athPrice = candles.length ? Math.max(...candles.map((x) => x.h)) : undefined;
  const site = t?.links.find((l) => /website|site|web/i.test(l.type))?.url;
  const twitter = t?.links.find((l) => /twitter|x$/i.test(l.type))?.url;
  const tabs: { id: Tab; label: string }[] = [
    { id: "holders", label: "Holders" },
    { id: "trading", label: "Traders" },
    { id: "findings", label: "Findings" },
    { id: "map", label: "Bubble map" },
    { id: "trace", label: "Funding" },
    { id: "dev", label: "Dev" },
    { id: "tech", label: "Tech" },
    { id: "launch", label: "Launch" },
    { id: "log", label: running ? "Log ●" : "Log" },
  ];

  return (
    <div className="mx-auto max-w-[1120px] px-4 pb-24 pt-6 sm:px-6 sm:pt-8">
      <TokenHero
        name={t?.name ?? (running ? "Reading token…" : "Token")}
        symbol={t?.symbol ? `$${t.symbol}` : undefined}
        image={t?.image}
        seed={address}
        actions={
          report && s ? (
            <div className="flex flex-wrap items-center gap-2">
              <ShareMenu r={report} />
              {alerts.who.size > 0 && <AlertButton on={alerts.on} toggle={alerts.toggle} />}
            </div>
          ) : undefined
        }
      />

      {report && <AlertFeed r={report} a={alerts} />}

      {autoFlagged && (
        <div className="mt-6 glass rounded-2xl px-4 py-3 font-sans text-[13px] text-[var(--muted)]">
          Dev wallet {shortAddr(autoFlagged)} was added to your flagged list as a serial launcher.
        </div>
      )}

      {failed ? (
        <div className="mt-8">
          <h2 className="font-sans text-[24px] font-bold">Can&apos;t scan this one.</h2>
          <p className="mt-2 font-sans text-[14px] text-[var(--muted)]">{error}</p>
          <button onClick={scan} className="mt-4 h-9 rounded-full bg-[#1d63ed] text-[#fff] px-5 text-[13.5px] font-semibold transition hover:brightness-110">
            Try again
          </button>
        </div>
      ) : !report || !s || !t ? (
        <div className="mt-8 overflow-hidden glass rounded-2xl">
          <StepLog steps={steps} running={running || !loaded} />
        </div>
      ) : (
        <div className="mt-8">
          <div className="min-w-0 space-y-10">
            <IncompleteNote c={report.coverage} running={running} onRetry={scan} />
            <div className="grid gap-x-5 gap-y-10 lg:grid-cols-[minmax(0,1fr)_400px]">
              <div className="min-w-0 space-y-3">
            {/* on a phone the score comes before the chart */}
            <div className="lg:hidden">
              <ScoreCard r={report} onTab={go} />
            </div>
            <div className="glass rounded-2xl p-5 sm:p-7">
              <PriceChart r={report} />
            </div>

            <StatRow
              items={[
                { k: "Liquidity", v: money(t.market.liquidityUsd) },
                { k: "Market cap", v: money(t.market.marketCap) },
                { k: "Holders", v: (report.holders?.holderCount ?? t.market.holders)?.toLocaleString() ?? "—" },
                { k: "All-time high", v: athPrice ? usd(athPrice) : "—" },
              ]}
            />

            <VolumeSplit r={report} />

            <StatRow
              items={[
                { k: "Top 10 hold", v: report.holders ? `${report.holders.top10ExInfra.toFixed(1)}%` : "not read", tone: (report.holders?.top10ExInfra ?? 0) >= 40 ? "red" : undefined },
                { k: "Linked wallets", v: report.holders?.transfersRead ? `${report.holders.linkedPercent.toFixed(1)}%` : "not read", tone: (report.holders?.linkedPercent ?? 0) >= 10 ? "red" : undefined },
                { k: "Dev bought at launch", v: t.launch?.launchBuy ? `${t.launch.launchBuy.percentSupply.toFixed(1)}%` : "none", tone: (t.launch?.launchBuy?.percentSupply ?? 0) >= 5 ? "red" : undefined },
                { k: "Insider profit", v: report.traders ? insiderText(report.traders) : "not read", tone: (report.traders?.insiderProfit ?? 0) > 0 ? "green" : undefined },
              ]}
            />

            <div className="pt-7">
              <ExitCheck r={report} />
            </div>
              </div>
              <div className="min-w-0 space-y-10">
            <div className="hidden lg:block">
              <ScoreCard r={report} onTab={go} />
            </div>
            <CheckPanel r={report} onFindings={() => go("findings")} onTab={(x) => go(x)} />
            <SinceLast since={report.since} />
            <SameTickerList s={report.sameTicker} symbol={t.symbol} />

            <section>
              <h2 className="font-sans text-[24px] font-bold tracking-[-0.035em]">About</h2>
              <div className="glass mt-3 rounded-2xl p-5 sm:p-6">
              <p className="font-sans text-[15px] leading-relaxed text-[var(--muted)]">
                {t.description?.trim() || "No token description."}
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-1.5 font-sans text-[13.5px] text-[var(--muted)]">
                <ChainBadge chain={chain} />
                <span className="mono">{shortAddr(address, 6, 4)}</span>
                <CopyButton text={address} />
                <span>· scanned {ago(report.scannedAt)}</span>
                {kept && <span>· last refresh was incomplete, showing the full scan</span>}
                {running && <span className="text-white">· updating…</span>}
              </div>
              <div className="mt-4">
                <LinkChips
                  links={[
                    ...(c ? [{ label: explorerName(explorerToken(c, address)), href: explorerToken(c, address) }] : []),
                    ...(t.launch?.pad && t.launch.padUrl ? [{ label: t.launch.pad, href: t.launch.padUrl }] : []),
                    ...(t.market.dexUrl ? [{ label: "Chart", href: t.market.dexUrl }] : []),
                    ...(site ? [{ label: "Website", href: site }] : []),
                    ...(twitter ? [{ label: "X", href: twitter, icon: <XLogo size={14} /> }] : []),
                  ]}
                />
              </div>
              </div>
            </section>
              </div>
            </div>

            <section id="details" className="scroll-mt-20">
              <TextTabs<Tab> tabs={tabs} value={tab === "overview" ? "holders" : tab} onChange={setTab} />
              <div className="mt-4 overflow-x-auto glass rounded-2xl">
            {tab === "log" ? (
              steps.length || running ? (
                <StepLog steps={steps} running={running} />
              ) : (
                <div className="p-5 font-sans text-[14px] text-[var(--muted)]">
                  {report?.errors.length ? (
                    <ul className="space-y-1">
                      {report.errors.map((e, i) => (
                        <li key={i} className="text-[#d6281b]">
                          <b>{e.step}:</b> {e.message}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    "Loaded from your history. Rescan to watch a fresh run."
                  )}
                </div>
              )
            ) : !report ? (
              <StepLog steps={steps} running={running} />
            ) : tab === "findings" ? (
              <Findings findings={report.findings} chain={report.token.chain} />
            ) : tab === "holders" || tab === "overview" ? (
              <HoldersTable h={report.holders} chain={report.token.chain} />
            ) : tab === "trading" ? (
              <>
                <TradersView t={report.traders} chain={report.token.chain} />
                <FlowView f={report.flow} holderCount={report.holders?.holderCount} chain={report.token.chain} />
              </>
            ) : tab === "map" ? (
              <BubbleMap report={report} chain={report.token.chain} />
            ) : tab === "dev" ? (
              <>
                <LaunchesTable l={report.launches} current={report.token.address} />
                <SolanaView s={report.solana} />
              </>
            ) : tab === "trace" ? (
              <><TraceView t={report.trace} /><NetworkView nets={report.network} trace={report.trace} chainHint={chain} /></>
            ) : tab === "launch" ? (
              <LaunchView t={report.token} chain={report.token.chain} />
            ) : (
              <TechView t={report.tech} />
            )}
              </div>
            </section>
          </div>

        </div>
      )}
    </div>
  );
}

function LaunchView({ t, chain }: { t: TokenReport["token"]; chain: string }) {
  const l = t.launch;
  if (!l) return <div className="p-6 font-sans text-[14px] text-[var(--muted)]">Couldn&apos;t read how this launched.</div>;
  const buy = l.launchBuy;
  return (
    <div>
      <div className="grid grid-cols-2 lg:grid-cols-4 [&>*]:border-b [&>*]:border-r [&>*]:border-[var(--line)]">
        <Stat k="Launched on" v={l.pad ?? (l.direct ? "own contract" : "unknown")} tone={l.pad ? undefined : "amber"} />
        <Stat k="Liquidity locked" v={l.locked === "code" ? "yes" : "not confirmed"} tone={l.locked === "code" ? "green" : "amber"} />
        <Stat k="Dev launch buy" v={buy ? `${buy.percentSupply.toFixed(buy.percentSupply < 1 ? 2 : 1)}%` : "none"} tone={buy ? (buy.percentSupply >= 5 ? "red" : buy.percentSupply >= 2 ? "amber" : undefined) : "green"} />
        <Stat k="$100 in and out" v={l.blocked ? "can't sell" : l.exit?.back !== undefined ? `$${l.exit.back.toFixed(2)}` : "—"} tone={l.blocked ? "red" : l.exit?.back !== undefined && l.exit.back < 85 ? "amber" : undefined} />
      </div>
      <div className="p-5 sm:p-7">
        <Row k="Launch buy">{buy ? `${buy.eth ? `${buy.eth.toFixed(4)} ETH → ` : ""}${Math.round(buy.tokens).toLocaleString()} tokens` : "none"}</Row>
        <Row k="Launch buy to">{buy?.recipient ? <Addr address={buy.recipient} chain={chain} /> : "—"}</Row>
        <Row k="Trades against">{l.quote ?? t.pair ?? "—"}</Row>
        <Row k="Supply">{t.supply ? Math.round(t.supply).toLocaleString() : "—"}</Row>
        <Row k="More can be minted">{l.mintable ? "yes" : "no"}</Row>
        <Row k="Contract owner">{l.owner ? <Addr address={l.owner} chain={chain} /> : "none"}</Row>
      </div>
    </div>
  );
}
