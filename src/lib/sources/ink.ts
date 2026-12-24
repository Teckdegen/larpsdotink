// Direct reads from Ink: batched contract calls, event logs and swap quotes.
import { CHAINS, rpcUrl } from "../chains";
import { fetchJson, pool } from "../http";

export const INK_RPC = process.env.INK_PUBLIC_RPC || "https://rpc-gel.inkonchain.com";
const MULTICALL = "0xca11bde05977b3631167028862be2a173976ca11";
/** Uniswap's v4 quoter on Ink: works out a real swap, hooks and fees included, without sending it. */
const V4_QUOTER = "0x3972c00f7ed4885e145823eb7c655375d275a1c5";
export const UNI_V4 = "0x360e68faccca8ca495c1b759fd9eee466db9fb32";
export const CALAMARI = "0x6e4723a612831afb9f5b2a5ae22723c37aab9560";
/** The public RPC refuses wider log queries. */
export const LOG_SPAN = 1000;

export const word = (v: string | bigint | number) => (typeof v === "string" ? v.replace(/^0x/, "").toLowerCase() : v.toString(16)).padStart(64, "0");
/** The nth 32-byte word of a return value. */
export const wordAt = (hex: string, i: number) => hex.slice(2 + i * 64, 2 + (i + 1) * 64);
export const addrAt = (hex: string, i: number) => `0x${wordAt(hex, i).slice(24)}`.toLowerCase();
export const uintAt = (hex: string, i: number) => BigInt(`0x${wordAt(hex, i) || "0"}`);

export async function inkRpc<T>(method: string, params: unknown[], ttl = 0): Promise<T> {
  // The public RPC goes first: Alchemy's free budget is shared with every other chain a scan reads.
  // Logs only work there too, the free tier allows tiny queries. If it stalls, Alchemy takes over quickly.
  const backup = method !== "eth_getLogs" && process.env.ALCHEMY_API_KEY ? rpcUrl(CHAINS.ink) : undefined;
  const urls = backup && backup !== INK_RPC ? [INK_RPC, backup] : [INK_RPC];
  let last: unknown;
  for (const url of urls) {
    try {
      const r = await fetchJson<{ result?: T; error?: { message: string } }>(url, { method: "POST", body: { jsonrpc: "2.0", id: 1, method, params }, ttl, retries: urls.length > 1 ? 0 : 2, timeoutMs: 8000 });
      if (!r.error) return r.result as T;
      last = new Error(`${method}: ${r.error.message}`);
      // the contract itself said no: another server would say the same
      if (/revert/i.test(r.error.message)) break;
    } catch (e) {
      last = e;
    }
  }
  throw last;
}

export const ethCall = (to: string, data: string, ttl = 60) => inkRpc<string>("eth_call", [{ to, data }, "latest"], ttl);

export interface Call {
  to: string;
  data: string;
}

/** aggregate3((address,bool,bytes)[]) with every call allowed to fail. */
export function encodeCalls(calls: Call[]): string {
  const heads: string[] = [];
  const tails: string[] = [];
  let offset = calls.length * 32;
  for (const c of calls) {
    const d = c.data.replace(/^0x/, "");
    const padded = d.padEnd(Math.ceil(d.length / 64) * 64, "0");
    const tail = word(c.to) + word(1) + word(96) + word(d.length / 2) + padded;
    heads.push(word(offset));
    tails.push(tail);
    offset += tail.length / 2;
  }
  return `0x82ad56cb${word(32)}${word(calls.length)}${heads.join("")}${tails.join("")}`;
}

/** Return data per call, undefined where the call failed. */
export function decodeResults(hex: string): (string | undefined)[] {
  const b = hex.slice(2);
  const num = (at: number) => Number(BigInt(`0x${b.slice(at * 2, at * 2 + 64) || "0"}`));
  const base = num(0);
  const n = num(base);
  const start = base + 32;
  return Array.from({ length: n }, (_, i) => {
    const at = start + num(start + i * 32);
    if (!num(at)) return undefined;
    const data = at + num(at + 32);
    const len = num(data);
    return len ? `0x${b.slice((data + 32) * 2, (data + 32 + len) * 2)}` : undefined;
  });
}

/** Many reads in a few requests. A batch that can't be read throws: missing data must not look like an empty answer. */
export async function multicall(calls: Call[], size = 250, ttl = 0): Promise<(string | undefined)[]> {
  const batches: Call[][] = [];
  for (let i = 0; i < calls.length; i += size) batches.push(calls.slice(i, i + size));
  const out = await pool(batches, 4, async (b) => decodeResults(await ethCall(MULTICALL, encodeCalls(b), ttl)));
  if (out.some((x) => !x)) throw new Error("Ink RPC didn't answer");
  return out.flatMap((x) => x!);
}

/** ABI string (or old-style bytes32), with control characters removed. */
export function decodeString(hex?: string): string {
  if (!hex || hex.length < 66) return "";
  const b = hex.slice(2);
  const raw = b.length === 64 ? b : (() => {
    const at = Number(BigInt(`0x${b.slice(0, 64)}`)) * 2;
    const len = Number(BigInt(`0x${b.slice(at, at + 64) || "0"}`)) * 2;
    return b.slice(at + 64, at + 64 + Math.min(len, 4000));
  })();
  return Buffer.from(raw, "hex").toString("utf8").replace(/[\p{Cc}\p{Cf}]/gu, "").trim();
}

export interface Log {
  address: string;
  topics: string[];
  data: string;
  blockNumber: string;
  transactionHash: string;
}

export interface TxReceipt {
  from: string;
  to: string | null;
  contractAddress: string | null;
  blockNumber: string;
  logs: Log[];
}

export const inkReceipt = (hash: string) => inkRpc<TxReceipt | null>("eth_getTransactionReceipt", [hash], 86400);

export async function inkHead(): Promise<{ block: number; time: number }> {
  const b = await inkRpc<{ number: string; timestamp: string }>("eth_getBlockByNumber", ["latest", false], 10);
  return { block: parseInt(b.number, 16), time: parseInt(b.timestamp, 16) };
}

/** When a block was made: Ink makes one every second. */
export function inkTime(block: number, head: { block: number; time: number }): string {
  return new Date((head.time - (head.block - block)) * 1000).toISOString();
}

export interface PoolKey {
  currency0: string;
  currency1: string;
  fee: number;
  tickSpacing: number;
  hooks: string;
  manager: string;
}

const INITIALIZE = "0xdd466e674ea557f56295e2d0218a125ea4b4f0f6f3307b95f85e6110838d6438";

/** The v4 pools a transaction opened, read from the pool manager's own event. */
export function poolsOpened(logs: Log[], token: string): { id: string; key: PoolKey }[] {
  const t = token.toLowerCase();
  return logs
    .filter((l) => l.topics[0] === INITIALIZE)
    .map((l) => ({
      id: l.topics[1].toLowerCase(),
      key: { currency0: `0x${l.topics[2].slice(26)}`, currency1: `0x${l.topics[3].slice(26)}`, fee: Number(uintAt(l.data, 0)), tickSpacing: Number(BigInt.asIntN(24, uintAt(l.data, 1))), hooks: addrAt(l.data, 2), manager: l.address.toLowerCase() },
    }))
    .filter((p) => p.key.currency0 === t || p.key.currency1 === t);
}

/** quoteExactInputSingle. Undefined when the swap itself would fail; throws when the RPC couldn't be reached. */
async function quote(k: PoolKey, zeroForOne: boolean, amount: bigint): Promise<bigint | undefined> {
  const data = `0xaa9d21cb${word(32)}${word(k.currency0)}${word(k.currency1)}${word(k.fee)}${word(BigInt.asUintN(256, BigInt(k.tickSpacing)))}${word(k.hooks)}${word(zeroForOne ? 1 : 0)}${word(amount)}${word(256)}${word(0)}`;
  try {
    const r = await ethCall(V4_QUOTER, data, 30);
    return r && r.length >= 66 ? uintAt(r, 0) : undefined;
  } catch (e) {
    if (/revert/i.test((e as Error).message)) return undefined;
    throw e;
  }
}

export interface ExitQuote {
  /** what $100 comes back as after buying and selling a small amount right now */
  back?: number;
  /** the pool quotes a buy but not a sell. A pool nobody bought from looks the same, so check the trades too */
  sellFails?: boolean;
}

/** Buy a little and sell it again, on paper, through the token's own pool. */
export async function exitQuote(k: PoolKey, token: string, supply: bigint): Promise<ExitQuote | undefined> {
  if (k.manager !== UNI_V4) return undefined;
  const sellDir = k.currency0 === token.toLowerCase();
  const out = await quote(k, sellDir, supply / 10_000n);
  if (!out) return (await quote(k, !sellDir, 1_000_000n)) ? { sellFails: true } : undefined;
  const bought = await quote(k, !sellDir, out);
  const again = bought && (await quote(k, sellDir, bought));
  return again ? { back: Math.min(100, Number((again * 10_000n) / out) / 100) } : undefined;
}
