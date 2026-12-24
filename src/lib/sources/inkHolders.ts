// Every holder of an Ink token, built from the chain: no free service lists them.
// Read who ever received the token, then ask the token for each one's balance right now.
import { CHAINS, rpcUrl } from "../chains";
import { fetchJson, pool } from "../http";
import { inkHead, multicall, uintAt, word } from "./ink";
import { SEL } from "./pads";

/** Alchemy pages of 1,000 transfers. Above this the token's life is sampled evenly instead. */
const MAX_PAGES = 48;
const SLICES = 12;
const MAX_WALLETS = 30_000;

interface Row {
  from: string;
  to: string | null;
}

async function page(token: string, from: number, to: number, pageKey?: string): Promise<{ rows: Row[]; next?: string }> {
  const r = await fetchJson<{ result?: { transfers: Row[]; pageKey?: string }; error?: { message: string } }>(rpcUrl(CHAINS.ink)!, {
    method: "POST",
    body: { jsonrpc: "2.0", id: 1, method: "alchemy_getAssetTransfers", params: [{ fromBlock: `0x${from.toString(16)}`, toBlock: `0x${to.toString(16)}`, contractAddresses: [token], category: ["erc20"], maxCount: "0x3e8", ...(pageKey ? { pageKey } : {}) }] },
    ttl: 0,
    retries: 2,
  });
  if (r.error) throw new Error(r.error.message);
  return { rows: r.result?.transfers ?? [], next: r.result?.pageKey };
}

export interface InkHolders {
  holders: { address: string; raw: bigint }[];
  /** % of supply these wallets add up to */
  covered: number;
  /** every transfer was read */
  complete: boolean;
}

export async function inkHolders(token: string, supply: bigint, firstBlock: number | undefined, progress: (m: string) => void): Promise<InkHolders> {
  if (!process.env.ALCHEMY_API_KEY) throw new Error("no holder data source for this token");
  const head = (await inkHead()).block;
  const start = firstBlock ?? 0;
  const seen = new Set<string>();
  const take = (rows: Row[]) => {
    for (const r of rows) if (r.to) seen.add(r.to.toLowerCase());
  };
  let pages = 1;
  let complete = true;
  const one = await page(token, start, head);
  take(one.rows);
  if (one.next) {
    // busy token: read its life in slices side by side, giving each slice the same share of the pages
    const span = Math.max(1, Math.ceil((head - start + 1) / SLICES));
    const per = Math.floor(MAX_PAGES / SLICES);
    const left: { from: number; to: number; next?: string }[] = [];
    const jobs = Array.from({ length: SLICES }, (_, i) => ({ from: start + i * span, to: Math.min(head, start + (i + 1) * span - 1) })).filter((s) => s.from <= s.to);
    const read = async (s: { from: number; to: number; next?: string }, max: number) => {
      let next = s.next;
      for (let i = 0; i < max; i++) {
        const p = await page(token, s.from, s.to, next);
        pages++;
        take(p.rows);
        next = p.next;
        if (!next) return;
      }
      left.push({ ...s, next });
    };
    const ok = await pool(jobs, 4, async (s) => (await read(s, per), true));
    if (ok.some((x) => !x)) complete = false;
    // quiet slices leave pages over for the busy ones
    progress(`reading holders · ${seen.size.toLocaleString()} wallets so far`);
    for (const s of left.splice(0)) {
      if (pages >= MAX_PAGES) {
        complete = false;
        break;
      }
      await read(s, MAX_PAGES - pages).catch(() => void (complete = false));
    }
    if (left.length) complete = false;
  }
  const wallets = [...seen].filter((a) => !/^0x0{40}$/.test(a)).slice(0, MAX_WALLETS);
  if (seen.size > MAX_WALLETS) complete = false;
  progress(`checking ${wallets.length.toLocaleString()} balances`);
  const bal = await multicall(wallets.map((w) => ({ to: token, data: SEL.balanceOf + word(w) })), 400);
  const holders = wallets.map((address, i) => ({ address, raw: bal[i] ? uintAt(bal[i]!, 0) : 0n })).filter((h) => h.raw > 0n);
  holders.sort((a, b) => (b.raw > a.raw ? 1 : b.raw < a.raw ? -1 : 0));
  const sum = holders.reduce((s, h) => s + h.raw, 0n);
  return { holders, covered: Number((sum * 10_000n) / supply) / 100, complete };
}
