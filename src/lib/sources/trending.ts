// What people are trading on Ink right now, from GeckoTerminal's trending list. Server only.
import { fetchJson } from "../http";
import type { TrendingToken } from "../query";
import { CHAINS } from "../chains";
import { bestPair, dexTokens } from "./market";
import { NOT_LAUNCHES } from "./pads";

interface Pool {
  attributes: {
    fdv_usd?: string | null;
    market_cap_usd?: string | null;
    reserve_in_usd?: string | null;
    volume_usd?: { h24?: string | null };
    price_change_percentage?: Record<string, string | null>;
  };
  relationships: { base_token: { data: { id: string } } };
}
interface Included {
  id: string;
  attributes: { address?: string; name?: string; symbol?: string; image_url?: string | null };
}

const num = (v?: string | null) => (v === undefined || v === null || !Number.isFinite(Number(v)) ? undefined : Number(v));
/** Below this a pool is too thin for its price to mean anything. */
const MIN_LIQUIDITY = 5_000;

/** One row per token, in trending order: money and wrapped coins out, thin pools out. */
export function trendingRows(pools: Pool[], included: Included[]): TrendingToken[] {
  const info = new Map(included.map((i) => [i.id, i.attributes]));
  const out = new Map<string, TrendingToken>();
  for (const p of pools) {
    const id = p.relationships.base_token.data.id;
    const t = info.get(id);
    const address = (t?.address ?? id.split("_").pop() ?? "").toLowerCase();
    if (!/^0x[0-9a-f]{40}$/.test(address) || !t?.symbol || NOT_LAUNCHES[address]) continue;
    const a = p.attributes;
    const volume = num(a.volume_usd?.h24) ?? 0;
    const seen = out.get(address);
    if (seen) {
      seen.volume24h += volume;
      continue;
    }
    if ((num(a.reserve_in_usd) ?? 0) < MIN_LIQUIDITY) continue;
    const c = a.price_change_percentage ?? {};
    out.set(address, {
      address,
      name: t.name ?? t.symbol,
      symbol: t.symbol.replace(/^\$+/, ""),
      image: t.image_url && /^https:\/\//.test(t.image_url) ? t.image_url : undefined,
      marketCap: num(a.market_cap_usd) ?? num(a.fdv_usd),
      volume24h: volume,
      change: { h1: num(c.h1), h6: num(c.h6), h24: num(c.h24) },
    });
  }
  return [...out.values()];
}

let last: TrendingToken[] | undefined;

/** Up to 10 tokens. When the source is down, the last list it gave. */
export async function trending(): Promise<TrendingToken[] | undefined> {
  try {
    const r = await fetchJson<{ data?: Pool[]; included?: Included[] }>("https://api.geckoterminal.com/api/v2/networks/ink/trending_pools?include=base_token&duration=24h", { ttl: 120, retries: 1 });
    const rows = trendingRows(r.data ?? [], r.included ?? []).slice(0, 10);
    const bare = rows.filter((x) => !x.image).map((x) => x.address);
    if (bare.length) {
      const pairs = await dexTokens(CHAINS.ink, bare).catch(() => []);
      for (const x of rows) x.image ??= bestPair(pairs, x.address)?.info?.imageUrl;
    }
    if (rows.length) last = rows;
  } catch {
    /* keep the last list */
  }
  return last;
}
