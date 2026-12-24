// Other Ink tokens using the same ticker, so people don't buy the wrong one.
import { CHAINS } from "../chains";
import { indexedTokens, indexReady } from "../sources/deployers";
import { bestPair, dexSearch, dexTokens } from "../sources/market";
import type { Finding, SameTicker, TwinToken } from "../types";

const norm = (s?: string) => (s ?? "").trim().replace(/^\$+/, "").toLowerCase();
/** Below this a market cap is mostly the launch floor, not real demand. */
const REAL_CAP = 50_000;
const PRICED = 60;

export interface Found {
  address: string;
  name: string;
  symbol: string;
  image?: string;
  marketCap?: number;
  deployedAt?: string;
  creator?: string;
}

export function pickTwins(self: { address: string; symbol: string; name?: string; marketCap?: number }, found: Found[], dev: string[], capped: boolean): SameTicker {
  const devs = new Set(dev.map((d) => d.toLowerCase()));
  const byAddr = new Map<string, TwinToken>();
  for (const t of found) {
    const address = t.address.toLowerCase();
    if (address === self.address.toLowerCase() || norm(t.symbol) !== norm(self.symbol)) continue;
    const old = byAddr.get(address);
    byAddr.set(address, {
      address,
      chain: "ink",
      name: t.name,
      symbol: t.symbol,
      image: t.image ?? old?.image,
      marketCap: t.marketCap ?? old?.marketCap,
      deployedAt: t.deployedAt ?? old?.deployedAt,
      sameDev: Boolean(old?.sameDev || (t.creator && devs.has(t.creator.toLowerCase()))),
    });
  }
  const all = [...byAddr.values()].sort((a, b) => (b.marketCap ?? 0) - (a.marketCap ?? 0));
  const sameDev = all.filter((t) => t.sameDev).length;
  const biggest = all[0];
  const bigger = biggest && (biggest.marketCap ?? 0) >= REAL_CAP && (biggest.marketCap ?? 0) >= 3 * (self.marketCap ?? 0) ? biggest : undefined;
  // a clearly bigger one first, then the dev's own relaunches, then copies using the same name, then by size
  const rank = (t: TwinToken) => (t === bigger ? 0 : t.sameDev ? 1 : self.name && norm(t.name) === norm(self.name) ? 2 : 3);
  const top = [...all].sort((a, b) => rank(a) - rank(b)).slice(0, 4);
  return { count: all.length, capped, sameDev, top, bigger };
}

export async function sameTicker(self: { address: string; symbol: string; name?: string; marketCap?: number }, dev: string[]): Promise<SameTicker> {
  const [dex, ready] = await Promise.all([dexSearch(self.symbol.replace(/^\$+/, ""), "ink").catch(() => undefined), indexReady()]);
  if (!dex && !ready.hookit) throw new Error("search is down");
  const ours = indexedTokens().filter((t) => norm(t.s) === norm(self.symbol));
  const pairs = ours.length ? await dexTokens(CHAINS.ink, ours.slice(0, PRICED).map((t) => t.a)).catch(() => []) : [];
  const found: Found[] = [
    ...(dex ?? []).map((p) => ({ address: p.baseToken.address, name: p.baseToken.name, symbol: p.baseToken.symbol, image: p.info?.imageUrl, marketCap: p.marketCap ?? p.fdv, deployedAt: p.pairCreatedAt ? new Date(p.pairCreatedAt).toISOString() : undefined })),
    ...ours.map((t) => {
      const p = bestPair(pairs, t.a);
      return { address: t.a, name: t.n, symbol: t.s, image: p?.info?.imageUrl, marketCap: p?.marketCap ?? p?.fdv, deployedAt: new Date(t.t * 1000).toISOString(), creator: t.ad };
    }),
  ];
  return pickTwins(self, found, dev, !ready.sentry);
}

/** Warnings only, no score change: anyone can copy a ticker, so it says nothing about this dev by itself. */
export function twinFindings(symbol: string, s: SameTicker | undefined, cap: (n: number) => string): Finding[] {
  if (!s?.count) return [];
  const out: Finding[] = [];
  const sym = `$${symbol.replace(/^\$+/, "")}`;
  if (s.bigger) out.push({ severity: "yellow", area: "market", text: `There's a bigger ${sym} at ${cap(s.bigger.marketCap!)} (${s.bigger.address.slice(0, 6)}…${s.bigger.address.slice(-4)}): check you have the right contract` });
  if (s.sameDev) out.push({ severity: "yellow", area: "dev", text: `Same dev launched ${s.sameDev} other ${sym} token${s.sameDev > 1 ? "s" : ""}` });
  if (!out.length) out.push({ severity: "info", area: "market", text: `${s.count}${s.capped ? "+" : ""} other Ink token${s.count > 1 || s.capped ? "s" : ""} use ${sym}` });
  return out;
}
