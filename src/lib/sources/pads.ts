// Launchpads on Ink: which one made a token, who launched it, and how.
import { fetchJson } from "../http";
import { rpcUrl, CHAINS } from "../chains";
import { addrAt, CALAMARI, decodeString, ethCall, exitQuote, inkReceipt, inkRpc, multicall, poolsOpened, uintAt, UNI_V4, word, type ExitQuote, type PoolKey, type TxReceipt } from "./ink";
import { safeFetch } from "./site";

export interface Pad {
  name: string;
  /** launch liquidity can't be pulled: "code" = checked in the published contract, "claim" = only the pad says so */
  locked?: "code" | "claim";
  site?: string;
}

const HOOKIT: Pad = { name: "Hookit", locked: "code", site: "https://hookit.fun" };
const SENTRY: Pad = { name: "Sentry", site: "https://www.sentry.trading" };

/** Launch contracts seen creating tokens on Ink. */
export const PADS: Record<string, Pad> = {
  "0x8098ed381d8145682618eb2de779db0d06d4050a": HOOKIT,
  "0xa770fdc230ac498563279d00d0519ece7b04f109": HOOKIT,
  "0xab6eae3092ae574bef0a16505fdf137072dcafdd": HOOKIT,
  "0x802ee2d4fd825075ca133d406214905033504314": SENTRY,
  "0xcf44b151aee1ef69677f24caded4d2d61b0d45bd": SENTRY,
  "0xdc37e11b68052d1539fa23386ee58ac444bf5be1": SENTRY,
  "0x733733e8eabb94832847abf0e0eed6031c3eb2e4": SENTRY,
  "0xb68a4ba9c58656e7d442309eb24ae471cb4607f7": { name: "Krakt", locked: "claim", site: "https://krakt.fun" },
  "0x5934a5c377309453746ee8aa5194f671930c09fa": { name: "Tsunami" },
  "0x1d74317d760f2c72a94386f50e8d10f2c902b899": { name: "InkyPump", site: "https://inkypump.com" },
  "0x7e038e8ceedab75294f9c41a9f670f4cfcbda704": { name: "KrakinK" },
  "0x5cee8fbd2613dcd57721f38d1352271340325723": { name: "Octopad", site: "https://octopad.fun" },
  "0x486df81e026826455fd783c56aaaced86cd4cc50": { name: "ALPHA" },
};

/** Hookit keeps every launch in a numbered list, so its whole history can be read. */
export const HOOKIT_FACTORIES = ["0x8098ed381d8145682618eb2de779db0d06d4050a", "0xa770fdc230ac498563279d00d0519ece7b04f109", "0xab6eae3092ae574bef0a16505fdf137072dcafdd"];
export const HOOKIT_OLD = HOOKIT_FACTORIES[2];
export const SENTRY_FACTORY = "0x802ee2d4fd825075ca133d406214905033504314";
/** Launched(address token, address creator, address base, bytes32 poolId) */
export const SENTRY_LAUNCHED = "0x2e144cbeb90a7ddaad7ace1357f5f9b26306fd21cec1734dfc85a1b85f48d238";
/** DevBuyExecuted(uint256 id, address buyer, uint256 quoteIn, uint256 tokensOut) */
const DEV_BUY = "0x202ca96c";
const TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";

export const SEL = {
  name: "0x06fdde03",
  symbol: "0x95d89b41",
  decimals: "0x313ce567",
  supply: "0x18160ddd",
  owner: "0x8da5cb5b",
  metadataURI: "0x03ee438c",
  balanceOf: "0x70a08231",
  launchCount: "0x27cca59f",
  launches: "0x7b443a76",
  launchedAt: "0x8347d1ef",
  tokenLaunchId: "0x2300f67b",
};

const WETH = "0x4200000000000000000000000000000000000006";
const ZERO = "0x0000000000000000000000000000000000000000";

/** Money and wrapped assets, not launches. */
export const NOT_LAUNCHES: Record<string, string> = {
  [WETH]: "WETH",
  "0x73e0c0d45e048d25fc26fa3159b0aa04bfa4db98": "kBTC",
  "0xe343167631d89b6ffc58b88d6b7fb0228795491d": "USDG",
  "0x0200c29006150606b650577bbe7b6248f58470c1": "USDT0",
  "0x2d270e6886d130d724215a266106e6832161eaed": "USDC",
};

export interface PadToken {
  address: string;
  name: string;
  symbol: string;
  decimals: number;
  /** raw units */
  supply: bigint;
  creator?: string;
  /** who sent the launch transaction */
  sender?: string;
  pad?: Pad;
  /** made by a plain contract deploy instead of a launchpad */
  direct: boolean;
  tx?: string;
  at?: string;
  poolId?: string;
  key?: PoolKey;
  quote?: string;
  launchBuy?: { eth: number; tokens: number; percentSupply: number; recipient?: string };
  meta: { description?: string; image?: string; links: { type: string; url: string }[] };
  /** still loading: IPFS can take a while, so nothing waits for it */
  metaLater?: Promise<PadToken["meta"] | undefined>;
  owner?: string;
  mintable?: boolean;
}

const IPFS = ["https://gateway.pinata.cloud/ipfs/", "https://ipfs.io/ipfs/", "https://nftstorage.link/ipfs/", "https://4everland.io/ipfs/"];

export const gateway = (u?: string) => {
  if (!u) return undefined;
  const cid = u.match(/^ipfs:\/\/(?:ipfs\/)?([A-Za-z0-9]+(?:\/[\w.%-]+)*)$/)?.[1];
  if (cid) return `https://gateway.pinata.cloud/ipfs/${cid}`;
  return /^https:\/\//i.test(u) ? u : undefined;
};

/** The creator's own words: name, picture and links. Written by whoever launched it, so nothing in it is trusted. */
export function parseMeta(text: string): PadToken["meta"] {
  let j: Record<string, unknown>;
  try {
    j = JSON.parse(text);
  } catch {
    return { links: [] };
  }
  if (!j || typeof j !== "object") return { links: [] };
  const str = (v: unknown, n: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, n) : undefined);
  const links: { type: string; url: string }[] = [];
  const add = (type: string, v: unknown, base: string) => {
    const s = str(v, 300);
    if (!s) return;
    const url = /^https?:\/\//i.test(s) ? s : /^@?[A-Za-z0-9_]{2,40}$/.test(s) && base ? base + s.replace(/^@/, "") : /^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(s) ? `https://${s}` : undefined;
    if (url) links.push({ type, url });
  };
  add("website", j.website ?? j.external_url ?? j.external_link, "");
  add("twitter", j.twitter ?? j.x, "https://x.com/");
  add("telegram", j.telegram, "https://t.me/");
  add("github", j.github, "https://github.com/");
  add("discord", j.discord, "");
  return { description: str(j.description, 2000), image: gateway(str(j.image, 400)), links };
}

async function readMeta(uri: string): Promise<PadToken["meta"]> {
  if (uri.startsWith("{")) return parseMeta(uri);
  const inline = uri.match(/^data:application\/json(;base64)?,(.*)$/s);
  if (inline) return parseMeta(inline[1] ? Buffer.from(inline[2], "base64").toString("utf8") : decodeURIComponent(inline[2]));
  const url = gateway(uri);
  if (!url) return { links: [] };
  // public IPFS gateways come and go: ask a few, the first real answer wins
  const cid = url.split("/ipfs/")[1];
  const urls = uri.startsWith("ipfs://") && cid ? IPFS.map((g) => g + cid) : [url];
  return Promise.any(
    urls.map(async (u) => {
      const text = (await safeFetch(u, { maxBytes: 100_000, timeoutMs: 20_000 })).text;
      if (!text.trim().startsWith("{")) throw new Error("not metadata");
      return parseMeta(text);
    }),
  );
}

/** The token's very first transfer is its mint, which happens in the launch transaction. */
async function firstTransfer(token: string): Promise<{ hash: string; at?: string } | undefined> {
  const url = rpcUrl(CHAINS.ink);
  if (!url || !process.env.ALCHEMY_API_KEY) return undefined;
  const r = await fetchJson<{ result?: { transfers?: { hash: string; metadata?: { blockTimestamp?: string } }[] }; error?: { message: string } }>(url, {
    method: "POST",
    body: { jsonrpc: "2.0", id: 1, method: "alchemy_getAssetTransfers", params: [{ fromBlock: "0x0", contractAddresses: [token], category: ["erc20"], order: "asc", maxCount: "0x1", withMetadata: true, excludeZeroValue: false }] },
    ttl: 86400,
  });
  if (r.error) throw new Error(r.error.message);
  const t = r.result?.transfers?.[0];
  return t && { hash: t.hash, at: t.metadata?.blockTimestamp };
}

/** The dev's own buy inside the launch transaction. */
export function launchBuyOf(rc: Pick<TxReceipt, "logs">, token: string, wallets: string[], supply: number, decimals: number, quote?: string): PadToken["launchBuy"] {
  const own = new Set(wallets.map((w) => w.toLowerCase()));
  const units = (h: string) => Number(BigInt(h) / 10n ** BigInt(Math.max(0, decimals - 6))) / 10 ** Math.min(6, decimals);
  let tokens = 0;
  let recipient: string | undefined;
  for (const l of rc.logs) {
    if (l.address.toLowerCase() !== token || l.topics[0] !== TRANSFER || l.topics.length !== 3) continue;
    const from = `0x${l.topics[1].slice(26)}`.toLowerCase();
    const to = `0x${l.topics[2].slice(26)}`.toLowerCase();
    if (own.has(to) && !own.has(from)) {
      tokens += units(l.data);
      recipient = to;
    }
    if (own.has(from) && !own.has(to)) tokens -= units(l.data);
  }
  if (!(tokens > 0) || !recipient) return undefined;
  const buy = rc.logs.find((l) => l.topics[0]?.startsWith(DEV_BUY));
  const native = quote === ZERO || quote === WETH;
  return { eth: buy && native ? Number(uintAt(buy.data, 0)) / 1e18 : 0, tokens, percentSupply: supply ? (tokens / supply) * 100 : 0, recipient };
}

export type PadResult = { ok: true; token: PadToken } | { ok: false; reason: "not-token" | "refused"; message: string };

export async function padToken(input: string): Promise<PadResult> {
  const a = input.toLowerCase();
  if (NOT_LAUNCHES[a]) return { ok: false, reason: "refused", message: `${NOT_LAUNCHES[a]} isn't a launchpad token, so there's nothing to check.` };
  const [name, symbol, dec, supply, uri, owner, ...ids] = await multicall(
    [
      ...[SEL.name, SEL.symbol, SEL.decimals, SEL.supply, SEL.metadataURI, SEL.owner].map((data) => ({ to: a, data })),
      ...HOOKIT_FACTORIES.map((to) => ({ to, data: SEL.tokenLaunchId + word(a) })),
    ],
    250,
    60,
  );
  const sym = decodeString(symbol).slice(0, 40);
  if (!sym || !supply || !dec) return { ok: false, reason: "not-token", message: "Not a token on Ink." };
  const decimals = Math.min(36, Number(uintAt(dec, 0)));
  const raw = uintAt(supply, 0);
  if (!raw) return { ok: false, reason: "refused", message: `$${sym} has no supply left.` };

  const t: PadToken = { address: a, name: decodeString(name).slice(0, 80) || sym, symbol: sym, decimals, supply: raw, direct: false, meta: { links: [] } };
  const o = owner && owner.length === 66 ? addrAt(owner, 0) : undefined;
  if (o && o !== ZERO) t.owner = o;

  // the launch record, straight from Hookit
  const at = ids.findIndex((x) => x && uintAt(x, 0) > 0n);
  if (at >= 0) {
    const f = HOOKIT_FACTORIES[at];
    const rec = await ethCall(f, SEL.launches + word(uintAt(ids[at]!, 0)), 600);
    if (addrAt(rec, 0) === a) {
      t.creator = addrAt(rec, 1);
      t.pad = PADS[f];
    }
  }

  t.metaLater = uri ? readMeta(decodeString(uri)).catch(() => undefined) : undefined;
  const [first, meta, code] = await Promise.all([
    firstTransfer(a),
    t.metaLater && Promise.race([t.metaLater, new Promise<undefined>((r) => setTimeout(() => r(undefined), 1500))]),
    at >= 0 ? undefined : inkRpc<string>("eth_getCode", [a, "latest"], 3600).catch(() => undefined),
  ]);
  if (meta) t.meta = meta;
  // mint(address,uint256) in the code and someone left in charge of it
  t.mintable = Boolean(code && t.owner && code.includes("6340c10f19"));
  if (!first) return { ok: true, token: t };
  t.tx = first.hash;
  t.at = first.at;
  const rc = await inkReceipt(first.hash);
  if (!rc) return { ok: true, token: t };
  t.sender = rc.from.toLowerCase();
  t.direct = !rc.to;
  // a launch can go through a router, so look at every contract that spoke up in the transaction
  const touched = [rc.to?.toLowerCase(), ...rc.logs.map((l) => l.address.toLowerCase())];
  t.pad ??= touched.map((x) => (x ? PADS[x] : undefined)).find(Boolean);
  const sentry = rc.logs.find((l) => l.topics[0] === SENTRY_LAUNCHED && addrAt(l.topics[1], 0) === a);
  if (sentry) t.creator = addrAt(sentry.topics[2], 0);
  t.creator ??= t.sender;
  const opened = poolsOpened(rc.logs, a);
  const main = opened.find((p) => p.key.manager === UNI_V4 || p.key.manager === CALAMARI) ?? opened[0];
  if (main) {
    t.poolId = main.id;
    t.key = main.key;
    t.quote = main.key.currency0 === a ? main.key.currency1 : main.key.currency0;
  }
  t.launchBuy = launchBuyOf(rc, a, [t.creator, t.sender], Number(raw) / 10 ** decimals, decimals, t.quote);
  return { ok: true, token: t };
}

export const padExit = (t: PadToken): Promise<ExitQuote | undefined> => (t.key ? exitQuote(t.key, t.address, t.supply) : Promise.resolve(undefined));

/** The wallets that count as the dev. */
export function padDevWallets(t: PadToken): { address: string; role: string }[] {
  const out: { address: string; role: string }[] = [];
  const add = (a: string | undefined, role: string) => {
    if (!a || a === ZERO) return;
    const e = out.find((w) => w.address === a);
    if (!e) out.push({ address: a, role });
    else if (!e.role.includes(role)) e.role += ` · ${role}`;
  };
  add(t.creator, "creator");
  add(t.sender, "deployer");
  return out;
}
