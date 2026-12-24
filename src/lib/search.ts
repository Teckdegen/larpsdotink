// Ink tokens matching a ticker or name. Server only.
import type { SearchHit } from "./query";
import { indexedTokens, indexReady } from "./sources/deployers";
import { CHAINS } from "./chains";
import { bestPair, dexSearch, dexTokens } from "./sources/market";

const norm = (s?: string) => (s ?? "").trim().replace(/^\$+/, "").toLowerCase();

/** Exact tickers first, then by market cap. Undefined when every source is down. */
export async function searchTokens(text: string): Promise<SearchHit[] | undefined> {
  const q = norm(text);
  const [dex, ready] = await Promise.all([dexSearch(text, "ink").catch(() => undefined), indexReady(2500)]);
  if (!dex && !ready.hookit) return undefined;
  const hits = new Map<string, SearchHit>();
  for (const p of dex ?? []) {
    const address = p.baseToken.address.toLowerCase();
    const best = bestPair(dex ?? [], address);
    if (!best || hits.has(address)) continue;
    hits.set(address, { chain: "ink", address, name: best.baseToken.name, symbol: best.baseToken.symbol, image: best.info?.imageUrl, marketCap: best.marketCap ?? best.fdv, deployedAt: best.pairCreatedAt ? new Date(best.pairCreatedAt).toISOString() : undefined, exact: norm(best.baseToken.symbol) === q });
  }
  const ours = indexedTokens()
    .filter((t) => norm(t.s).includes(q) || norm(t.n).includes(q))
    .sort((a, b) => Number(norm(b.s) === q) - Number(norm(a.s) === q) || b.t - a.t)
    .slice(0, 30);
  const missing = ours.filter((t) => !hits.has(t.a));
  const pairs = missing.length ? await dexTokens(CHAINS.ink, missing.map((t) => t.a)).catch(() => []) : [];
  for (const t of missing) {
    const p = bestPair(pairs, t.a);
    hits.set(t.a, { chain: "ink", address: t.a, name: t.n || t.s, symbol: t.s, image: p?.info?.imageUrl, marketCap: p?.marketCap ?? p?.fdv, deployedAt: new Date(t.t * 1000).toISOString(), exact: norm(t.s) === q });
  }
  return [...hits.values()].sort((a, b) => Number(b.exact) - Number(a.exact) || (b.marketCap ?? 0) - (a.marketCap ?? 0)).slice(0, 6);
}
