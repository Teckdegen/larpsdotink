// Full token scan. Streams progress through `emit` and returns the report.
import { CHAINS, chainByKey, CHAIN_LIST } from "../chains";
import { decodeString, multicall } from "../sources/ink";
import { NOT_LAUNCHES, padDevWallets, padExit, padToken, SEL, type PadToken } from "../sources/pads";
import { hasHistory } from "../sources/history";
import { goplusAddressFlags } from "../sources/goplus";
import { bestPair, dexTokens, type DexPair } from "../sources/market";
import type { LocalLists, TokenInfo, TokenReport } from "../types";
import { devFlows } from "./dev";
import { analyzeHolders } from "./holders";
import { launchHistory } from "./launches";
import { fmt } from "./classify";
import { combine, scoreDev, scoreHolders, scoreTech } from "./score";
import { guarded, SCAN_BUDGET_MS, short, step, type Emit, type StepCtx } from "./step";
import { gatherTech } from "./tech";
import { traceAuto, traceChains } from "./trace";
import { scanStamp } from "../stamp";
import { applyCoverage, tokenCoverage } from "./coverage";
import { sameTicker, twinFindings } from "./copycats";
import { gatherFlow, scoreFlow } from "./flow";
import { gatherTraders, scoreTraders } from "./traders";
import { geckoPool, geckoTopPool, geckoTrades } from "../sources/market";
import type { ExplorerTokenTx } from "../sources/explorer";
import { warmIndex } from "../sources/deployers";
import { scoreSolana, solanaDetail, solanaHistory } from "./solana";
import { funderNetworks, scoreNetworks } from "./network";

const ETH = new Set(["0x0000000000000000000000000000000000000000", "0x4200000000000000000000000000000000000006"]);

function tokenInfo(t: PadToken, quote: string | undefined, p?: DexPair): TokenInfo {
  const links = [...t.meta.links];
  for (const w of p?.info?.websites ?? []) links.push({ type: "website", url: w.url });
  for (const x of p?.info?.socials ?? []) links.push({ type: x.type, url: x.url });
  return {
    chain: "ink",
    address: t.address,
    name: t.name,
    symbol: t.symbol,
    image: t.meta.image ?? p?.info?.imageUrl,
    description: t.meta.description,
    deployedAt: t.at ?? (p?.pairCreatedAt ? new Date(p.pairCreatedAt).toISOString() : undefined),
    deployTx: t.tx,
    launchpad: t.pad?.name,
    supply: Number(t.supply) / 10 ** t.decimals,
    decimals: t.decimals,
    poolAddress: t.poolId ?? p?.pairAddress,
    pair: quote ?? p?.quoteToken.symbol,
    warnings: [],
    links: dedupeLinks(links),
    launch: { pad: t.pad?.name, padUrl: t.pad?.site, locked: t.pad?.locked, direct: t.direct, quote, launchBuy: t.launchBuy, owner: t.owner, mintable: t.mintable },
    market: {
      priceUsd: p?.priceUsd ? Number(p.priceUsd) : undefined,
      marketCap: p?.marketCap ?? p?.fdv,
      liquidityUsd: p?.liquidity?.usd,
      volume24h: p?.volume?.h24,
      change1h: p?.priceChange?.h1,
      change24h: p?.priceChange?.h24,
      pairAddress: p?.pairAddress ?? t.poolId,
      dexUrl: p?.url,
    },
  };
}

async function quoteSymbol(a?: string): Promise<string | undefined> {
  if (!a) return undefined;
  if (ETH.has(a)) return "ETH";
  return NOT_LAUNCHES[a] ?? (decodeString((await multicall([{ to: a, data: SEL.symbol }], 1, 86400).catch(() => []))[0]) || undefined);
}

function dedupeLinks(links: { type: string; url: string }[]) {
  const seen = new Set<string>();
  return links.filter((l) => {
    const k = l.url.trim().toLowerCase().replace(/\/$/, "");
    if (!k || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

export type Resolved = { ok: true; token: TokenInfo; launch: PadToken } | { ok: false; reason: "not-token" | "refused"; message: string };

/** Any launched token on Ink. Stablecoins, wrapped assets and plain wallets are refused with a reason. */
export async function resolveToken(address: string): Promise<Resolved> {
  const [r, pairs] = await Promise.all([padToken(address), dexTokens(CHAINS.ink, [address]).catch(() => [])]);
  if (!r.ok) return r;
  return { ok: true, launch: r.token, token: tokenInfo(r.token, await quoteSymbol(r.token.quote), bestPair(pairs, address)) };
}

export async function scanToken(address: string, lists: LocalLists, send: Emit): Promise<TokenReport | undefined> {
  const emit = guarded(send);
  warmIndex(); // background: keeps the launch index fresh for the funder checks
  const ctx: StepCtx = { emit, errors: [], deadline: Date.now() + SCAN_BUDGET_MS };
  const resolved = await step(ctx, "resolve", "Reading the launch", async (done) => {
    const r = await resolveToken(address);
    if (!r.ok) throw new Error(r.message);
    done(`${r.token.name} ($${r.token.symbol}) on ${chainByKey(r.token.chain)!.name}`);
    return r;
  });
  if (!resolved) {
    emit({ t: "error", message: ctx.errors[0]?.message ?? "Token not found" });
    return undefined;
  }
  const { token, launch } = resolved;
  const chain = chainByKey(token.chain)!;

  // Dev wallets
  const devWallets =
    (await step(ctx, "dev", "Identifying dev wallets", async (done) => {
      const wallets = padDevWallets(launch);
      if (!wallets.length) throw new Error("couldn't find who launched it");
      done(wallets.map((w) => `${short(w.address)} (${w.role})`).join(", "));
      return wallets;
    })) ?? [];
  const devAddrs = devWallets.map((w) => w.address);

  // talks only to the project's site and GitHub, so it runs alongside everything below
  const techJob = step(ctx, "tech", "Website & GitHub", async (done) => {
    if (!launch.meta.links.length && !launch.meta.image) {
      const m = await launch.metaLater;
      if (m) {
        token.description ??= m.description;
        token.image = m.image ?? token.image;
        token.links = dedupeLinks([...m.links, ...token.links]);
      }
    }
    const t = await gatherTech(token, (m) => emit({ t: "step", id: "tech", label: "Website & GitHub", status: "run", detail: m }));
    const fails = t.checks?.filter((c) => c.status === "fail").length ?? 0;
    done(
      `${t.repos.length} repo${t.repos.length === 1 ? "" : "s"} · site ${t.site ? (t.site.ok ? "up" : "down") : "none"} · ${t.checks?.length ?? 0} checks${fails ? `, ${fails} failed` : ""}${t.githubLimited ? " · GitHub busy" : ""}`,
      fails ? "warn" : "ok",
    );
    return t;
  });

  const exitJob = step(ctx, "security", "Can you sell it back", async (done) => {
    const x = await padExit(launch);
    if (!x) {
      done("this pool can't be priced ahead of time", "skip");
      return undefined;
    }
    done(x.back !== undefined ? `$100 in and out comes back as $${x.back.toFixed(2)}` : "a small sell didn't go through", (x.back ?? 0) < 85 ? "warn" : "ok");
    return x;
  });

  const twinsJob = step(ctx, "twins", "Other tokens with this ticker", async (done) => {
    const s = await sameTicker({ address: token.address, symbol: token.symbol, name: token.name, marketCap: token.market.marketCap }, devAddrs);
    done(s.count ? `${s.count}${s.capped ? "+" : ""} others${s.sameDev ? ` · ${s.sameDev} by the same dev` : ""}${s.bigger ? " · one is much bigger" : ""}` : "none", s.sameDev || s.bigger ? "warn" : "ok");
    return s;
  });

  // this token's own trades are asked for first: they come from the slowest source
  const tapeJob = geckoTopPool(chain, token.address).then(async (main) => {
    const id = main?.address ?? token.market.pairAddress ?? token.poolAddress;
    // nothing lists this pool and it has no market: there are no trades to wait for
    if (!id || (!main && !token.market.pairAddress)) return undefined;
    await Promise.all([geckoPool(chain, id), geckoTrades(chain, id)]).catch(() => undefined);
    return id;
  });

  const history: { transfers?: ExplorerTokenTx[]; isInfra?: (a: string) => boolean } = {};
  const holdersJob = step(ctx, "holders", "Holders, snipers & linked wallets", async (done) => {
    const h = await analyzeHolders(chain, token, devAddrs, lists, (m) => emit({ t: "step", id: "holders", label: "Holders, snipers & linked wallets", status: "run", detail: m }), history);
    done(
      [
        `top10 ${h.top10ExInfra.toFixed(1)}%`,
        `${h.clusters.length} linked groups (${h.linkedPercent.toFixed(1)}%)`,
        h.bundle && `bundle: ${h.bundle.wallets} wallets, hold ${h.bundle.heldPercent.toFixed(1)}%`,
        h.fresh && `${h.fresh.count}/${h.fresh.sampled} fresh`,
        h.devDistribution && `dev sent to ${h.devDistribution.recipients}`,
        `${h.transfersRead ?? 0} transfers read`,
      ]
        .filter(Boolean)
        .join(" · "),
      h.linkedPercent > 10 || h.top10ExInfra > 35 || (h.bundle?.heldPercent ?? 0) >= 10 ? "warn" : "ok",
    );
    return h;
  });

  const flowsJob = devAddrs.length
    ? step(ctx, "devsells", "Dev buys & sells", async (done) => {
        if (!hasHistory(chain)) {
          done("no history for this chain", "skip");
          return undefined;
        }
        const r = await devFlows(chain, token.address, devAddrs);
        done(r.soldPercent === undefined ? "dev received no tokens" : `sent out ${r.soldPercent.toFixed(1)}% of received`, (r.soldPercent ?? 0) > 20 ? "warn" : "ok");
        return r;
      })
    : undefined;

  const launchesJob = devAddrs.length
    ? step(ctx, "launches", "Dev launch history (all chains)", async (done) => {
        const h = await launchHistory(devAddrs, {
          onProgress: (m) => emit({ t: "step", id: "launches", label: "Dev launch history (all chains)", status: "run", detail: m }),
        });
        done(`${h.total} launches · ${h.rugged} rugged · ${h.dead} dead · ${h.alive} alive`, h.rugged + h.dead > h.alive ? "warn" : "ok");
        return h;
      })
    : undefined;

  const solWallets = [] as string[];
  const solanaJob = devAddrs.length
    ? step(ctx, "solana", "Solana & pump.fun launches", async (done) => {
        const s = await solanaHistory(devAddrs, solWallets, (m) => emit({ t: "step", id: "solana", label: "Solana & pump.fun launches", status: "run", detail: m }));
        done(solanaDetail(s), s.wallets.some((w) => w.isRugger) ? "warn" : s.wallets.length || !s.failed.length ? "ok" : "skip");
        return s;
      })
    : undefined;

  const traceJob = devAddrs.length
    ? step(ctx, "trace", "Funding trace (3 hops, auto chain)", async (done) => {
        const r = await traceAuto(traceChains([], chain.key), devAddrs[0], lists, (m) =>
          emit({ t: "step", id: "trace", label: "Funding trace (3 hops, auto chain)", status: "run", detail: m }),
        );
        if (!r) {
          done("no readable history", "skip");
          return undefined;
        }
        const t = r.trace;
        done(`${r.chain.name}: ${t.ruggerHop ? `rugger found ${t.ruggerHop} hop(s) back` : `${t.nodes.length - 1} hops · ${t.stoppedReason ?? "clean"}`}`, t.ruggerHop ? "warn" : "ok");
        return t;
      })
    : undefined;

  // these two need the holder list and the funding trail
  const [holders, trace] = await Promise.all([holdersJob, traceJob]);
  const networkJob = trace && trace.nodes.length > 1
    ? step(ctx, "network", "Who else the funders paid", async (done) => {
        const nets = await funderNetworks(trace, { holders, devWallets: devAddrs, lists }, {
          onNetwork: (n) => emit({ t: "step", id: "network", label: "Who else the funders paid", status: "run", detail: `hop ${n.depth} ${short(n.funder)}: ${n.totalFunded} wallets · ${n.ruggers} ruggers · ${n.holders} holders · ${n.snipers} snipers` }),
        });
        const bad = nets.reduce((s, n) => s + n.ruggers + n.holders + n.snipers, 0);
        done(nets.length ? `${nets.reduce((s, n) => s + n.totalFunded, 0)} funded wallets · ${bad} linked to ruggers or this token` : "no regular wallet in the funding trail to expand", bad ? "warn" : "ok");
        return nets;
      }, 75_000)
    : undefined;

  const tradersJob = history.transfers?.length
    ? step(ctx, "traders", "Top traders & who profited", async (done) => {
        const t = await gatherTraders(
          chain,
          { address: token.address, deployedAt: token.deployedAt, supply: token.supply, priceUsd: token.market.priceUsd, poolAddress: token.poolAddress ?? token.market.pairAddress },
          history.transfers ?? [],
          Boolean(holders?.historyComplete),
          {
            isInfra: history.isInfra ?? (() => false),
            dev: devAddrs,
            holders,
            devFunders: (trace?.nodes ?? []).slice(1, 4).map((n) => n.address),
            launchBuy: token.launch?.launchBuy,
          },
          (m) => emit({ t: "step", id: "traders", label: "Top traders & who profited", status: "run", detail: m }),
        );
        if (!t) {
          done("no price history for this pool", "skip");
          return undefined;
        }
        done(
          `${t.swaps.toLocaleString()} swaps · ${t.wallets} traders · ${t.profitable} in profit · ${t.linkedWinners} top winners linked`,
          t.linkedWinners >= 3 || t.insiderProfit >= 1000 ? "warn" : "ok",
        );
        return t;
      })
    : undefined;

  const network = await networkJob;
  const flow = await step(ctx, "flow", "Trading flow & wash check", async (done) => {
    const f = await gatherFlow(chain, await tapeJob, { devWallets: devAddrs, holders, network });
    if (!f) {
      done("no trades found", "skip");
      return undefined;
    }
    done(
      `${f.sampled} recent trades · ${f.traders} wallets · ${Math.round(f.roundTripShare)}% round-trip volume${f.insiderSellUsd >= 1 ? ` · insiders sold $${Math.round(f.insiderSellUsd).toLocaleString()}` : ""}`,
      f.roundTripShare >= 50 || f.insiderSellUsd >= 100 ? "warn" : "ok",
    );
    return f;
  });

  const devGoplus = devAddrs.length
    ? ((await step(ctx, "devflags", "Dev wallet reputation (GoPlus)", async (done) => {
        const flags = await goplusAddressFlags(chain, devAddrs[0]);
        done(flags.length ? flags.join(", ") : "no flags", flags.length ? "warn" : "ok");
        return flags;
      })) ?? [])
    : [];

  const [tech, twins, flows, launches, solana, traders] = await Promise.all([techJob, twinsJob, flowsJob, launchesJob, solanaJob, tradersJob]);
  const exit = await exitJob;
  if (token.launch && exit) {
    token.launch.exit = exit;
    // a pool nobody bought from can't pay a seller either, so it only counts once real buyers tried
    const x = traders?.exits;
    token.launch.blocked = Boolean(exit.sellFails && x && x.buyers >= 10 && x.sellers === 0);
  }

  const flagged = devAddrs.some((d) => lists.flagged.some((f) => f.toLowerCase() === d));
  const dev = devAddrs.length
    ? {
        primary: devAddrs[0],
        wallets: devWallets,
        soldPercent: flows?.soldPercent,
        receivedTokens: flows?.received,
        sentTokens: flows?.sent,
        flagged,
        goplusFlags: devGoplus,
      }
    : undefined;

  const hs = scoreHolders(holders, undefined, token.warnings, token.launch);
  const ds = scoreDev(dev, launches, trace, token.address);
  const ns = scoreNetworks(network);
  hs.score = clamp(hs.score + ns.holderDelta);
  ds.score = clamp(ds.score + ns.devDelta);
  for (const x of ns.findings) (x.area === "holders" ? hs : ds).findings.push(x);
  const ss = scoreSolana(solana);
  ds.score = clamp(ds.score + ss.devDelta);
  ds.findings.push(...ss.findings);
  const ts = scoreTraders(traders);
  hs.score = clamp(hs.score + ts.holderDelta);
  ds.score = clamp(ds.score + ts.devDelta);
  for (const x of ts.findings) (x.area === "dev" ? ds : hs).findings.push(x);
  const fs = scoreFlow(flow, holders?.holderCount, token.market.volume24h);
  hs.score = clamp(hs.score + fs.holderDelta);
  ds.score = clamp(ds.score + fs.devDelta);
  for (const x of fs.findings) (x.area === "dev" ? ds : hs).findings.push(x);
  hs.findings.push(...twinFindings(token.symbol, twins, (n) => `$${fmt(n)}`));
  const coverage = tokenCoverage({ chain: chain.key, holders, devSells: flows, launches, trace, traders, network });
  const { scores, findings } = combine(
    hs,
    ds,
    scoreTech(tech, token.deployedAt),
    token.market,
  );

  return {
    version: 1,
    stamp: scanStamp(),
    scannedAt: new Date().toISOString(),
    token,
    holders,
    flow,
    traders,
    dev,
    launches,
    solana,
    trace,
    network,
    tech,
    findings,
    scores: applyCoverage(scores, coverage),
    coverage,
    sameTicker: twins,
    errors: ctx.errors,
  };
}

export const SUPPORTED_CHAINS = CHAIN_LIST.map((c) => c.key);

const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));
