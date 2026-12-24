// Who launched what on Ink: creator address -> their tokens. Read straight from the launch contracts.
//
// Hookit keeps a numbered list, so all of it is read. Sentry only leaves events, so the last few days are read.
// It lives in memory: a restart just reads it again.
import { pool } from "../http";
import { addrAt, decodeString, inkHead, inkRpc, LOG_SPAN, multicall, uintAt, word, type Log } from "./ink";
import { HOOKIT_FACTORIES, HOOKIT_OLD, SEL, SENTRY_FACTORY, SENTRY_LAUNCHED } from "./pads";

const SENTRY_DAYS = Math.max(1, Math.min(14, Number(process.env.INDEX_DAYS) || 3));
const REFRESH_MS = 3 * 60_000;
export const INK_ID = 57073;

export interface IndexedToken {
  /** token contract */
  a: string;
  s: string;
  n: string;
  /** launched at, epoch seconds */
  t: number;
  c: number;
  /** creator */
  ad: string;
  pad: "Hookit" | "Sentry";
}

const tokens = new Map<string, IndexedToken>();
let byLauncher = new Map<string, IndexedToken[]>();
const nextId = new Map<string, number>();
let sentryBlock: number | undefined;
let hookitDone = false;
let sentryDone = false;
let hookitRun: Promise<void> | undefined;
let sentryRun: Promise<void> | undefined;
let hookitAt = 0;
let sentryAt = 0;

function rebuild() {
  const m = new Map<string, IndexedToken[]>();
  for (const t of [...tokens.values()].sort((x, y) => y.t - x.t)) m.set(t.ad, [...(m.get(t.ad) ?? []), t]);
  byLauncher = m;
}

async function store(rows: Omit<IndexedToken, "s" | "n">[]) {
  const fresh = rows.filter((r) => !tokens.has(r.a));
  if (!fresh.length) return;
  const names = await multicall(fresh.flatMap((r) => [{ to: r.a, data: SEL.symbol }, { to: r.a, data: SEL.name }]));
  fresh.forEach((r, i) => tokens.set(r.a, { ...r, s: decodeString(names[i * 2]).slice(0, 40), n: decodeString(names[i * 2 + 1]).slice(0, 80) }));
  rebuild();
}

async function readHookit() {
  const counts = await multicall(HOOKIT_FACTORIES.map((to) => ({ to, data: SEL.launchCount })));
  for (const [i, f] of HOOKIT_FACTORIES.entries()) {
    const total = Number(uintAt(counts[i] ?? "0x0", 0));
    const from = nextId.get(f) ?? 0;
    // ids start at 0 or 1 depending on the factory: read one past the count and drop what comes back empty
    const ids = Array.from({ length: Math.max(0, total + 1 - from) }, (_, k) => from + k);
    const recs = await multicall(ids.map((id) => ({ to: f, data: SEL.launches + word(id) })));
    const times = f === HOOKIT_OLD ? await multicall(ids.map((id) => ({ to: f, data: SEL.launchedAt + word(id) }))) : [];
    const rows = recs.flatMap((r, k) => {
      if (!r || /^0x0{40}$/.test(addrAt(r, 0))) return [];
      return [{ a: addrAt(r, 0), ad: addrAt(r, 1), t: Number(f === HOOKIT_OLD ? uintAt(times[k] ?? "0x0", 0) : uintAt(r, 8)), c: INK_ID, pad: "Hookit" as const }];
    });
    await store(rows);
    nextId.set(f, total);
  }
  hookitDone = true;
}

async function readSentry() {
  const head = await inkHead();
  const from = sentryBlock ?? head.block - SENTRY_DAYS * 86_400; // Ink makes a block a second
  const spans: number[] = [];
  for (let b = from; b <= head.block; b += LOG_SPAN) spans.push(b);
  // newest first, so a scan that starts while this runs already sees recent launches
  spans.reverse();
  const read = await pool(spans, 3, (b) =>
    inkRpc<Log[]>("eth_getLogs", [{ address: SENTRY_FACTORY, topics: [SENTRY_LAUNCHED], fromBlock: `0x${b.toString(16)}`, toBlock: `0x${Math.min(b + LOG_SPAN - 1, head.block).toString(16)}` }]),
  );
  await store(
    read.flatMap((l) => l ?? []).map((l) => ({ a: addrAt(l.topics[1], 0), ad: addrAt(l.topics[2], 0), t: head.time - (head.block - parseInt(l.blockNumber, 16)), c: INK_ID, pad: "Sentry" as const })),
  );
  // a gap means the next run starts over from the same place
  if (read.some((l) => !l)) return;
  sentryBlock = head.block + 1;
  sentryDone = true;
}

/** Start or refresh the reads in the background. Never throws. */
export function warmIndex() {
  const now = Date.now();
  if (!hookitRun && now - hookitAt > REFRESH_MS) {
    hookitRun = readHookit()
      .then(() => void (hookitAt = Date.now()))
      .catch(() => undefined)
      .finally(() => (hookitRun = undefined));
  }
  if (!sentryRun && now - sentryAt > REFRESH_MS) {
    sentryRun = readSentry()
      .then(() => void (sentryAt = Date.now()))
      .catch(() => undefined)
      .finally(() => (sentryRun = undefined));
  }
}

/** Wait for the first read, but not forever. */
export async function indexReady(ms = 20_000, sentryMs = Math.min(ms, 4000)): Promise<{ hookit: boolean; sentry: boolean }> {
  warmIndex();
  // Sentry's list is a long read of old events: take what's there, a dev's own launches are also found from their wallet
  const wait = (job: Promise<void> | false | undefined, t: number) => (job ? Promise.race([job, new Promise<void>((r) => setTimeout(r, t))]) : undefined);
  await Promise.all([wait(!hookitDone && hookitRun, ms), wait(!sentryDone && sentryRun, sentryMs)]);
  return { hookit: hookitDone, sentry: sentryDone };
}

export interface IndexStatus {
  tokens: number;
  launchers: number;
  /** ISO of the oldest launch covered */
  since?: string;
  complete: boolean;
}

export async function indexStatus(): Promise<IndexStatus> {
  let oldest = Infinity;
  for (const t of tokens.values()) if (t.t && t.t < oldest) oldest = t.t;
  return { tokens: tokens.size, launchers: byLauncher.size, since: Number.isFinite(oldest) ? new Date(oldest * 1000).toISOString() : undefined, complete: hookitDone && sentryDone };
}

/** Tokens this address launched, newest first. */
export async function launchesOf(address: string): Promise<IndexedToken[] | undefined> {
  return byLauncher.get(address.toLowerCase());
}

export const indexedToken = (address: string) => tokens.get(address.toLowerCase());
export const indexedTokens = () => [...tokens.values()];
