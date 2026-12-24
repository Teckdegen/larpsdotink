// "Check my bags": the Ink tokens a wallet holds, what they're worth, and each dev's record.
import { CHAINS } from "../chains";
import { pool } from "../http";
import { INFRA } from "../labels";
import { indexedToken, indexReady } from "../sources/deployers";
import { heldTokens } from "../sources/history";
import { decodeString, multicall, uintAt } from "../sources/ink";
import { bestPair, dexTokens, type DexPair } from "../sources/market";
import { NOT_LAUNCHES, SEL } from "../sources/pads";
import type { Bag, BagsReport } from "../types";
import { isSerialRugger, RUG_RULES } from "./classify";
import { quickRecord } from "./launches";

const MAX_BAGS = 30;
const MAX_READ = 120;

/** Pure: the one-word read on a bag. The full scan has the real answer. */
export function bagFlag(b: Pick<Bag, "marketCap" | "liquidityUsd" | "warned" | "dev" | "mine">): Bag["flag"] {
  if (b.warned) return "warned";
  if (!b.mine && b.dev && isSerialRugger({ analysed: b.dev.analysed, rugged: 0, dead: b.dev.bad })) return "rugger";
  if ((b.marketCap !== undefined && b.marketCap < RUG_RULES.deadMcap) || (b.liquidityUsd !== undefined && b.liquidityUsd < RUG_RULES.deadLiquidity)) return "dead";
  return undefined;
}

export async function walletBags(wallet: string): Promise<BagsReport> {
  const w = wallet.toLowerCase();
  const failed: string[] = [];
  const [held] = await Promise.all([heldTokens(CHAINS.ink, w).catch(() => (failed.push("Ink"), [])), indexReady()]);
  const mine = held.map((h) => ({ ...h, address: h.address.toLowerCase() })).filter((h) => !NOT_LAUNCHES[h.address] && !INFRA.has(h.address));
  const pairs: DexPair[] = [];
  let unread = 0;
  const picked = mine.slice(0, MAX_READ);
  const chunks = Array.from({ length: Math.ceil(picked.length / 30) }, (_, i) => picked.slice(i * 30, i * 30 + 30));
  await pool(chunks, 4, async (c) => {
    try {
      pairs.push(...(await dexTokens(CHAINS.ink, c.map((h) => h.address))));
    } catch {
      unread += c.length;
    }
  });
  // airdropped junk with no market and no known launch isn't a bag
  const real = picked.flatMap((h) => {
    const p = bestPair(pairs, h.address);
    const t = indexedToken(h.address);
    return p || t ? [{ ...h, p, t }] : [];
  });
  const meta = await multicall(real.flatMap((h) => [SEL.symbol, SEL.name, SEL.decimals].map((data) => ({ to: h.address, data }))));
  const found = real.map((h, i) => {
    const dec = meta[i * 3 + 2] ? Number(uintAt(meta[i * 3 + 2]!, 0)) : 18;
    const tokens = Number(h.raw) / 10 ** dec;
    const price = h.p?.priceUsd ? Number(h.p.priceUsd) : undefined;
    const admin = h.t?.ad;
    return { chain: "ink" as const, address: h.address, name: decodeString(meta[i * 3 + 1]).slice(0, 80), symbol: decodeString(meta[i * 3]).slice(0, 40), image: h.p?.info?.imageUrl, tokens, valueUsd: price !== undefined ? tokens * price : undefined, marketCap: h.p?.marketCap ?? h.p?.fdv, liquidityUsd: h.p?.liquidity?.usd, admin, mine: admin === w, warned: false };
  });
  const all = found.sort((a, b) => (b.valueUsd ?? 0) - (a.valueUsd ?? 0));
  const shown = all.slice(0, MAX_BAGS);
  const devs = [...new Set(shown.filter((b) => b.admin && !b.mine).map((b) => b.admin as string))];
  const records = new Map<string, Bag["dev"]>();
  await pool(devs, 4, async (d) => {
    const r = await quickRecord(d).catch(() => undefined);
    if (r) records.set(d, { launches: r.launches, analysed: r.analysed, bad: r.rugs });
  });
  const bags: Bag[] = shown.map(({ admin, ...b }) => {
    const dev = admin && !b.mine ? records.get(admin) : undefined;
    return { ...b, dev, flag: bagFlag({ ...b, dev }) };
  });
  return { wallet: w, total: all.length, valueUsd: all.reduce((a, b) => a + (b.valueUsd ?? 0), 0), bags, failed, unread: unread + Math.max(0, mine.length - MAX_READ) };
}
