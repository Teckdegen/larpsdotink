// Trader PnL: every swap in the token's on-chain transfer history, priced with GeckoTerminal candles,
// rolled up per wallet (realized + unrealized). The most profitable wallets are then traced: who funded
// them, and are they tied to the dev, a holder group, or each other.
import { ledger } from "./ledger";
import type { Chain } from "../chains";
import { pool } from "../http";
import type { ExplorerTokenTx } from "../sources/explorer";
import { ethPriceAt, geckoCandles, geckoPriceHistory, geckoTopPool } from "../sources/market";
import { tokenTransfers } from "../sources/history";
import { getReceipt, hasRpc, nonce, tokenMoves } from "../sources/rpc";
import type { DevTrade, Finding, Cluster, HolderAnalysis, LocalLists, TraderAnalysis, TraderPnl, TraderTie } from "../types";
import { tieSummary } from "../ties";
import { BURN } from "./dev";
import { collapseRouters } from "./swaps";
import { classifyAddress, findFunder } from "./trace";

const TRACE_TOP = 12;

export type PriceAt = (unix: number) => number | undefined;

/** Nearest minute candle within 3 minutes, else the hour candle, else the nearest anything. */
export function priceLookup(minute: [number, number][], hour: [number, number][]): PriceAt {
  const near = (arr: [number, number][], t: number) => {
    if (!arr.length) return undefined;
    let lo = 0;
    let hi = arr.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (arr[mid][0] < t) lo = mid + 1;
      else hi = mid;
    }
    const a = arr[Math.max(0, lo - 1)];
    const b = arr[lo];
    return Math.abs(a[0] - t) <= Math.abs(b[0] - t) ? a : b;
  };
  return (t) => {
    const m = near(minute, t);
    if (m && Math.abs(m[0] - t) <= 180) return m[1];
    const h = near(hour, t - 1800);
    if (h && Math.abs(h[0] + 1800 - t) <= 3600) return h[1];
    return m?.[1] ?? h?.[1];
  };
}

interface Ctx {
  isInfra: (a: string) => boolean;
  dev: Set<string>;
  priceNow?: number;
  /** current balance by wallet (tokens), when known */
  balance?: (a: string) => number | undefined;
  snipers?: Set<string>;
  /** What the dev really paid at launch. The first minute's candle closes after the pump, so it can't price this one. */
  launchBuy?: { wallet: string; usd: number };
}

/** Pure: per-wallet PnL from transfers + a price function. */
export function computePnl(
  transfers: ExplorerTokenTx[],
  priceAt: PriceAt,
  ctx: Ctx,
): { wallets: TraderPnl[]; swaps: number; priced: number; devTrades: DevTrade[] } {
  const devTrades: DevTrade[] = [];
  const by = new Map<string, TraderPnl>();
  const net = new Map<string, number>();
  // What each wallet's tokens cost it. The cost travels with the tokens, so sending them out isn't a loss
  // and selling tokens another wallet paid for isn't free money.
  const bag = new Map<string, { qty: number; cost: number }>();
  const bagOf = (a: string) => bag.get(a) ?? bag.set(a, { qty: 0, cost: 0 }).get(a)!;
  const add = (a: string, qty: number, cost: number) => {
    const b = bagOf(a);
    b.qty += qty;
    b.cost += cost;
  };
  const take = (a: string, qty: number) => {
    const b = bagOf(a);
    const cost = b.qty > 0 ? b.cost * Math.min(1, qty / b.qty) : 0;
    b.qty = Math.max(0, b.qty - qty);
    b.cost -= cost;
    return cost;
  };
  const soldCost = new Map<string, number>();
  let launchBuy = ctx.launchBuy;
  const get = (a: string) => {
    let w = by.get(a);
    if (!w) {
      w = { address: a, buys: 0, sells: 0, boughtTokens: 0, soldTokens: 0, buyUsd: 0, sellUsd: 0, holdTokens: 0, holdUsd: 0, pnlUsd: 0, links: [] };
      by.set(a, w);
    }
    return w;
  };
  let swaps = 0;
  let priced = 0;
  const got = new Map<string, Map<string, { amt: number; hash: string }>>();
  for (const t of transfers) {
    const from = t.from.toLowerCase();
    const to = t.to.toLowerCase();
    const amt = Number(t.value) / 10 ** Number(t.tokenDecimal || 18);
    if (!(amt > 0)) continue;
    net.set(to, (net.get(to) ?? 0) + amt);
    net.set(from, (net.get(from) ?? 0) - amt);
    const fi = ctx.isInfra(from) || /^0x0{40}$/.test(from);
    const ti = ctx.isInfra(to);
    if (!fi && !ti) {
      // wallet-to-wallet: tokens that arrive with no cost basis
      const w = get(to);
      w.receivedTokens = (w.receivedTokens ?? 0) + amt;
      const s = got.get(to) ?? new Map<string, { amt: number; hash: string }>();
      const e = s.get(from);
      s.set(from, { amt: (e?.amt ?? 0) + amt, hash: e?.hash ?? t.hash });
      got.set(to, s);
      add(to, amt, take(from, amt));
      continue;
    }
    if (fi && ti) continue;
    if (BURN.test(to)) {
      take(from, amt); // burned, not sold: nobody got paid
      continue;
    }
    const at = Number(t.timeStamp);
    const p = priceAt(at);
    swaps++;
    if (p !== undefined) priced++;
    const who = fi ? to : from;
    let usd = (p ?? 0) * amt;
    let launch = false;
    if (fi && launchBuy && who === launchBuy.wallet) {
      usd = launchBuy.usd;
      launch = true;
      launchBuy = undefined; // only the first buy is the launch buy
    }
    if (fi) add(who, amt, usd);
    else soldCost.set(who, (soldCost.get(who) ?? 0) + take(who, amt));
    if (ctx.dev.has(who)) devTrades.push({ at, kind: fi ? "buy" : "sell", usd, wallet: who, tokens: amt, hash: t.hash, ...(launch ? { launch } : {}) });
    if (fi) {
      const w = get(to);
      w.buys++;
      w.boughtTokens += amt;
      w.buyUsd += usd;
      if (!w.firstBuyAt) w.firstBuyAt = new Date(at * 1000).toISOString();
    } else {
      const w = get(from);
      w.sells++;
      w.soldTokens += amt;
      w.sellUsd += usd;
      w.lastSellAt = new Date(at * 1000).toISOString();
    }
  }
  for (const w of by.values()) {
    w.holdTokens = Math.max(0, ctx.balance?.(w.address) ?? net.get(w.address) ?? 0);
    w.holdUsd = w.holdTokens * (ctx.priceNow ?? 0);
    // tokens we know left but didn't see sold (cut-off history) count as neither profit nor loss
    const b = bagOf(w.address);
    const heldCost = b.qty > 0 ? b.cost * Math.min(1, w.holdTokens / b.qty) : 0;
    w.realizedUsd = w.sellUsd - (soldCost.get(w.address) ?? 0);
    w.pnlUsd = w.realizedUsd + w.holdUsd - heldCost;
    w.roi = w.buyUsd > 0 ? w.pnlUsd / w.buyUsd : undefined;
    const senders = got.get(w.address);
    if (senders) {
      const all = [...senders.entries()].sort((a, b) => b[1].amt - a[1].amt);
      // the dev counts even when someone else sent more, but not for dust
      const [from, s] = all.find(([a, x]) => ctx.dev.has(a) && x.amt >= 0.05 * (w.boughtTokens + (w.receivedTokens ?? 0))) ?? all[0];
      w.receivedFrom = from;
      w.receivedTx = s.hash;
    }
    if (ctx.dev.has(w.address)) w.role = "dev";
    else if (ctx.snipers?.has(w.address)) w.role = "sniper";
  }
  return { wallets: [...by.values()], swaps, priced, devTrades };
}

/** Can normal people sell? Wallets that bought, minus the dev's side, and how many of them got out. */
export function exitsOf(traders: Pick<TraderPnl, "role" | "buys" | "sells">[]): { buyers: number; sellers: number } {
  const normal = traders.filter((w) => w.buys > 0 && w.role !== "dev" && w.role !== "linked");
  return { buyers: normal.length, sellers: normal.filter((w) => w.sells > 0).length };
}

/**
 * What the dev's side made. Money taken out by selling counts even when the bag they kept is under water:
 * a paper loss on unsold tokens doesn't give buyers their money back.
 */
export function insiderProfitOf(traders: Pick<TraderPnl, "role" | "pnlUsd" | "realizedUsd">[]): number {
  const made = (w: Pick<TraderPnl, "pnlUsd" | "realizedUsd">) => Math.max(w.pnlUsd, w.realizedUsd ?? w.pnlUsd);
  // the dev's own wallets are one pocket; a tied wallet's loss doesn't cancel what the dev made
  const dev = traders.filter((w) => w.role === "dev").reduce((a, w) => a + made(w), 0);
  return Math.max(0, dev) + traders.filter((w) => w.role === "linked").reduce((a, w) => a + Math.max(0, made(w)), 0);
}

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const names = (a: string[]) => (a.length > 3 ? `${a.slice(0, 3).map(short).join(", ")} and ${a.length - 3} more` : a.map(short).join(a.length === 2 ? " and " : ", "));

/** Pure: write down exactly who each top trader is tied to. `personal` = wallets confirmed not to be exchanges, bridges or contracts. */
export function tieTraders(
  traced: TraderPnl[],
  ctx: { dev: Set<string>; devFunders: string[]; personal: Set<string>; holders?: Pick<HolderAnalysis, "clusters" | "holders"> },
) {
  const clusters = ctx.holders?.clusters ?? [];
  const steps = ctx.devFunders.map((a) => a.toLowerCase());
  for (const w of traced) {
    const ties: TraderTie[] = [];
    const funder = w.funder && ctx.personal.has(w.funder) ? w.funder : undefined;
    const source = w.receivedFrom && ctx.personal.has(w.receivedFrom) ? w.receivedFrom : undefined;
    if (ctx.dev.has(w.address)) ties.push({ kind: "dev", text: "is the dev's own wallet", to: [w.address] });
    else {
      if (funder && ctx.dev.has(funder)) ties.push({ kind: "dev", text: `funded by the dev (${short(funder)})`, to: [funder], tx: w.fundTx });
      if (source && ctx.dev.has(source)) ties.push({ kind: "dev", text: `got tokens straight from the dev (${short(source)})`, to: [source], tx: w.receivedTx });
      if (steps.includes(w.address)) ties.push({ kind: "dev", text: steps[0] === w.address ? "funded the dev" : "is in the dev's funding trail", to: [...ctx.dev].slice(0, 1) });
      const step = funder ? steps.indexOf(funder) : -1;
      if (funder && step >= 0) ties.push({ kind: "dev", text: step === 0 ? `funded by ${short(funder)}, the wallet that funded the dev` : `funded by ${short(funder)}, ${step + 1} steps back in the dev's funding trail`, to: [funder], tx: w.fundTx });
    }
    // buying in the same block can be chance, so a group held together by that is not proof of a tie
    // and a shared funder only counts when it's a private wallet
    const solid = (c: Cluster) => Boolean(c.reasons?.length) && c.reasons!.every((x) => !/same launch block/.test(x) && (!/^same funder/.test(x) || ctx.personal.has(c.funder) || c.members.includes(c.funder)));
    const own = clusters.find((c) => c.members.includes(w.address) && solid(c));
    if (own) {
      const others = own.members.filter((m) => m !== w.address);
      const why = own.reasons?.[0] ? `: ${own.reasons[0]}` : "";
      if (others.length) ties.push({ kind: own.funderLabel === "DEV" ? "dev" : "group", text: `linked to holder${others.length > 1 ? "s" : ""} ${names(others)}${why}`, to: others });
    } else if (funder && !ctx.dev.has(funder)) {
      const same = (ctx.holders?.holders ?? []).filter((h) => h.funder === funder && h.address !== w.address).map((h) => h.address);
      if (same.length) ties.push({ kind: "holder", text: `same funder (${short(funder)}) as holder${same.length > 1 ? "s" : ""} ${names(same)}`, to: same, tx: w.fundTx });
    }
    const twins = funder && !ctx.dev.has(funder) ? traced.filter((x) => x !== w && x.funder === funder).map((x) => x.address) : [];
    if (twins.length) ties.push({ kind: "trader", text: `same funder (${short(funder!)}) as top trader${twins.length > 1 ? "s" : ""} ${names(twins)}`, to: twins, tx: w.fundTx });
    const fed = source && !ctx.dev.has(source) ? traced.filter((x) => x !== w && x.receivedFrom === source).map((x) => x.address) : [];
    if (fed.length) ties.push({ kind: "trader", text: `got its tokens from ${short(source!)}, like top trader${fed.length > 1 ? "s" : ""} ${names(fed)}`, to: fed, tx: w.receivedTx });
    const direct = traced.filter((x) => x !== w && !ctx.dev.has(x.address) && (x.address === w.funder || x.address === w.receivedFrom)).map((x) => x.address);
    if (direct.length) ties.push({ kind: "trader", text: `${direct[0] === w.funder ? "funded by" : "got tokens from"} top trader ${short(direct[0])}`, to: direct, tx: direct[0] === w.funder ? w.fundTx : w.receivedTx });
    const order = { dev: 0, group: 1, holder: 2, trader: 3 };
    ties.sort((a, b) => order[a.kind] - order[b.kind]);
    w.ties = ties;

    // worth knowing, but not a tie to anybody
    const notes: string[] = [];
    if (w.receivedFrom && !ctx.dev.has(w.receivedFrom) && (w.receivedTokens ?? 0) > w.boughtTokens * 0.5) notes.push(`sold tokens it got from ${short(w.receivedFrom)}, not from buying`);
    if (w.funder && w.fundedAt && w.firstBuyAt && Date.parse(w.firstBuyAt) - Date.parse(w.fundedAt) < 6 * 3600_000 && Date.parse(w.firstBuyAt) >= Date.parse(w.fundedAt) && (w.txCount ?? 99) <= 10) notes.push("fresh wallet funded just before buying");
    w.links = [...ties.map((t) => t.text), ...notes];
    // only ties to the dev make a wallet part of the dev's side
    if (!w.role && ties.some((t) => t.kind === "dev")) w.role = "linked";
  }
}

const LATE_TXS = 60;

/** Busy tokens are read from launch up to a cap. The dev's own trades after that point still count, so fetch them. */
export async function lateDevTrades(chain: Chain, token: string, dev: string[], seen: ExplorerTokenTx[], isInfra: (a: string) => boolean): Promise<ExplorerTokenTx[]> {
  if (!hasRpc(chain)) return [];
  const lastBlock = Number(seen[seen.length - 1].blockNumber);
  const lists = await pool(dev.slice(0, 3), 3, (w) => tokenTransfers(chain, token, { address: w, sort: "asc", limit: 1000 }));
  const byHash = new Map<string, ExplorerTokenTx>();
  for (const t of lists.flatMap((l) => l ?? [])) if (Number(t.blockNumber) > lastBlock) byHash.set(t.hash, t);
  const txs = [...byHash.values()].sort((a, b) => Number(a.blockNumber) - Number(b.blockNumber)).slice(0, LATE_TXS);
  // the whole transaction, so a sale through a router isn't mistaken for a plain transfer
  const full = await pool(txs, 5, async (t) => {
    const receipt = await getReceipt(chain, t.hash);
    return receipt ? tokenMoves(receipt, token).map((m) => ({ ...t, ...m })) : [];
  });
  return collapseRouters(full.flatMap((x) => x ?? []), isInfra);
}

export async function gatherTraders(
  chain: Chain,
  token: { address: string; deployedAt?: string; supply?: number; priceUsd?: number; poolAddress?: string },
  transfers: ExplorerTokenTx[],
  complete: boolean,
  ctx: { isInfra: (a: string) => boolean; dev: string[]; holders?: HolderAnalysis; devFunders: string[]; launchBuy?: { eth: number; recipient?: string } },
  progress: (m: string) => void,
): Promise<TraderAnalysis | undefined> {
  if (!transfers.length) return undefined;
  // a busy GeckoTerminal shouldn't cost us the whole section: we already know the token's pool from the launch
  const top: { address: string; createdAt?: string } | undefined = (await geckoTopPool(chain, token.address)) ?? (token.poolAddress ? { address: token.poolAddress } : undefined);
  if (!top) return undefined;
  progress("pricing every swap");
  const launchAt = Number(transfers[0].timeStamp);
  const [history, chart, eth, late] = await Promise.all([
    geckoPriceHistory(chain, top.address, token.address, top.createdAt ?? token.deployedAt),
    geckoCandles(chain, top.address, token.address, top.createdAt ?? token.deployedAt),
    ctx.launchBuy?.eth && ctx.launchBuy.recipient ? ethPriceAt(launchAt) : undefined,
    complete ? [] : lateDevTrades(chain, token.address, ctx.dev, transfers, ctx.isInfra).catch(() => []),
  ]);
  const { minute } = history;
  // the chart's candles are the same prices, coarser: use them if the detailed ones didn't load
  const hour = minute.length || history.hour.length ? history.hour : chart.candles.map((c) => [c.t, c.c] as [number, number]);
  if (!minute.length && !hour.length) return undefined;
  const dev = new Set(ctx.dev.map((d) => d.toLowerCase()));
  const pctOf = new Map((ctx.holders?.holders ?? []).map((h) => [h.address, h.percent]));
  const priceNow = token.priceUsd ?? minute.at(-1)?.[1] ?? hour.at(-1)?.[1];
  const { wallets, swaps, priced, devTrades } = computePnl([...transfers, ...late], priceLookup(minute, hour), {
    isInfra: ctx.isInfra,
    dev,
    priceNow,
    snipers: new Set(ctx.holders?.earlyBuyers ?? []),
    launchBuy: eth && ctx.launchBuy?.recipient ? { wallet: ctx.launchBuy.recipient.toLowerCase(), usd: ctx.launchBuy.eth * eth } : undefined,
    // full history → balances from transfers; otherwise trust the holder list where we have it
    balance: complete ? undefined : (a) => (pctOf.has(a) ? ((pctOf.get(a) ?? 0) / 100) * (token.supply ?? 1e9) : undefined),
  });

  const traders = wallets.filter((w) => w.buys + w.sells > 0);
  traders.sort((a, b) => b.pnlUsd - a.pnlUsd);
  const winners = traders.filter((w) => w.pnlUsd > 0);
  const traced = winners.slice(0, TRACE_TOP);

  // trace the winners
  progress(`tracing the ${traced.length} most profitable traders`);
  await pool(traced, 4, async (w) => {
    const [f, n] = await Promise.all([findFunder(chain, w.address).catch(() => undefined), hasRpc(chain) ? nonce(chain, w.address).catch(() => undefined) : Promise.resolve(undefined)]);
    w.funder = f?.from;
    w.fundTx = f?.hash;
    w.fundedAt = f?.at;
    w.txCount = n;
  });

  // Links. Exchanges, bridges and contracts pay thousands of strangers, so sharing one proves nothing:
  // only a funder or sender confirmed to be somebody's own wallet can tie two traders together.
  progress("checking who the winners are tied to");
  const shared = [...new Set(traced.flatMap((w) => [w.funder, w.receivedFrom]).filter((a): a is string => Boolean(a)))].filter((a) => !dev.has(a));
  const personal = new Set<string>(dev);
  await pool(shared, 4, async (a) => {
    if (ctx.isInfra(a)) return;
    const c = await classifyAddress(chain, a, { hubs: [], flagged: [], trusted: [] } as unknown as LocalLists);
    if (c.kind === "eoa") personal.add(a);
  });
  tieTraders(traced, { dev, devFunders: ctx.devFunders, personal, holders: ctx.holders });

  // split-and-dump: one wallet hands tokens to several wallets that sell them
  const bySource = new Map<string, TraderPnl[]>();
  for (const w of traders) if (w.receivedFrom && (w.receivedTokens ?? 0) > w.boughtTokens && w.sells > 0) bySource.set(w.receivedFrom, [...(bySource.get(w.receivedFrom) ?? []), w]);
  const distributors = [...bySource.entries()]
    .filter(([, r]) => r.length >= 3)
    .map(([address, r]) => ({ address, recipients: r.length, soldUsd: r.reduce((a, w) => a + w.sellUsd, 0), isDev: dev.has(address), members: [...r].sort((a, b) => b.sellUsd - a.sellUsd).slice(0, 30).map((w) => w.address) }))
    .sort((a, b) => b.soldUsd - a.soldUsd);
  const distSet = new Set(distributors.map((d) => d.address));
  for (const w of traders) if (w.receivedFrom && distSet.has(w.receivedFrom) && !w.role) w.role = "split";

  const insiders = traders.filter((w) => w.role === "dev" || w.role === "linked");
  const sum = (xs: TraderPnl[], k: "pnlUsd" | "sellUsd" | "buyUsd") => xs.reduce((a, w) => a + w[k], 0);
  return {
    pool: top.address,
    swaps,
    pricedShare: swaps ? (priced / swaps) * 100 : 0,
    complete,
    wallets: traders.length,
    profitable: winners.length,
    losing: traders.filter((w) => w.pnlUsd < 0).length,
    totalProfit: sum(winners, "pnlUsd"),
    totalLoss: -sum(traders.filter((w) => w.pnlUsd < 0), "pnlUsd"),
    top10Share: (() => {
      const all = sum(winners, "pnlUsd");
      return all > 0 ? (sum(winners.slice(0, 10), "pnlUsd") / all) * 100 : 0;
    })(),
    exits: exitsOf(traders),
    insiderProfit: insiderProfitOf(traders),
    devProfit: insiderProfitOf(traders.filter((w) => w.role === "dev")),
    devSold: sum(traders.filter((w) => w.role === "dev"), "sellUsd"),
    insiderCashedOut: sum(insiders, "sellUsd") - sum(insiders, "buyUsd"),
    linkedWinners: traced.filter((w) => w.ties?.length).length,
    sniperProfit: sum(traders.filter((w) => w.role === "sniper"), "pnlUsd"),
    top: traced,
    distributors: distributors.slice(0, 8),
    // fall back to the close prices already fetched for PnL if the candle call was rate limited
    chart: chart.candles.length
      ? chart
      : (minute.length >= 10 ? minute : hour).length >= 2
        ? { frame: minute.length >= 10 ? "1m" : "1h", candles: (minute.length >= 10 ? minute : hour).map(([t, c]) => ({ t, o: c, h: c, l: c, c, v: 0 })) }
        : undefined,
    devTrades: devTrades.slice(0, 200),
    biggestLosers: traders
      .filter((w) => w.pnlUsd < 0)
      .slice(-5)
      .reverse(),
  };
}

const usd = (n: number) => `$${Math.abs(n) >= 1000 ? `${(n / 1000).toFixed(Math.abs(n) >= 10_000 ? 0 : 1)}K` : Math.round(n)}`;

export function scoreTraders(t: TraderAnalysis | undefined): { holderDelta: number; devDelta: number; findings: Finding[] } {
  let holderDelta = 0;
  let devDelta = 0;
  const f = ledger(() => holderDelta + devDelta);
  if (!t || t.pricedShare < 50 || t.swaps < 10) return { holderDelta, devDelta, findings: f };
  const devWin = t.devProfit ?? 0;
  if (t.insiderProfit >= 1000 && t.insiderCashedOut >= 500) {
    devDelta -= t.insiderProfit >= 10_000 ? 20 : 12;
    f.push({ severity: "red", area: "dev", text: `Dev and wallets tied to it made ${usd(t.insiderProfit)} trading this token${devWin > 0 ? ` (dev alone ${usd(devWin)})` : ""}` });
  } else if (t.insiderProfit >= 200) {
    devDelta -= 5;
    f.push({ severity: "yellow", area: "dev", text: `Dev-linked wallets are up ${usd(t.insiderProfit)} on this token` });
  }
  for (const d of (t.distributors ?? []).slice(0, 2)) {
    const bad = d.isDev || d.soldUsd >= 1000;
    if (bad) holderDelta -= d.isDev ? 15 : 10;
    f.push({
      severity: bad ? "red" : "yellow",
      area: "holders",
      text: `Split or airdrop dump: ${d.isDev ? "the dev" : `${d.address.slice(0, 6)}…${d.address.slice(-4)}`} sent tokens to ${d.recipients} wallets that then sold ${usd(d.soldUsd)}`,
    });
  }
  if (t.exits && t.exits.buyers >= 30 && t.exits.sellers === 0) {
    holderDelta -= 30;
    f.push({ severity: "red", area: "contract", text: `${t.exits.buyers} normal wallets bought and none has sold: you may not be able to get out` });
  }
  const linked = t.linkedWinners;
  if (linked >= 1) {
    if (linked >= 3) holderDelta -= 12;
    const details = t.top.filter((w) => w.ties?.length).map((w) => ({ address: w.address, text: w.ties![0].text, tx: w.ties![0].tx, usd: w.pnlUsd }));
    f.push({ severity: linked >= 3 ? "red" : "yellow", area: "holders", text: `${linked} of the ${t.top.length} most profitable traders ${linked === 1 ? "is" : "are"} tied: ${tieSummary(t.top)}`, details });
  }
  if (t.top10Share >= 80 && t.totalProfit >= 2000) f.push({ severity: "info", area: "market", text: `10 wallets took ${Math.round(t.top10Share)}% of all profit (${usd(t.totalProfit)})` });
  if (t.sniperProfit >= 1000) f.push({ severity: "info", area: "holders", text: `Launch snipers are up ${usd(t.sniperProfit)} combined` });
  if (t.losing > 0 && t.profitable > 0) f.push({ severity: "info", area: "market", text: `${t.profitable} wallets in profit, ${t.losing} at a loss (${usd(t.totalLoss)} lost)` });
  return { holderDelta, devDelta, findings: f };
}
