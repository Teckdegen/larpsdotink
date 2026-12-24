// Shared fetch layer: timeouts, small retry, per-host pacing and an in-memory TTL cache.
// Everything runs in the local Next.js server process, so the cache lives as long as `npm run dev`.

type CacheEntry = { value: unknown; expires: number };
const cache = new Map<string, CacheEntry>();
const MAX_CACHE = 5000;

const hostQueues = new Map<string, Promise<void>>();
/** Minimum gap between requests per host (ms). Keeps free tiers happy. */
const HOST_GAP: Record<string, number> = {
  "api.etherscan.io": 220, // ~5 req/s free
  "api.geckoterminal.com": 2100, // 30 req/min
  "api.gopluslabs.io": 1100,
  "api.github.com": 100,
  "rdap.org": 300,
  "api.routescan.io": 550, // keyless free tier, ~2 req/s
};

// Alchemy's free tier counts "compute units": about 500 a second, measured over ten seconds, so short bursts are fine.
const CU: Record<string, number> = { alchemy_getAssetTransfers: 150, eth_getLogs: 75, eth_call: 26, eth_getCode: 20, eth_getTransactionCount: 20, eth_getTransactionReceipt: 20 };
const CU_RATE = 450;
const CU_BURST = 3000;
let cuLeft = CU_BURST;
let cuAt = Date.now();
let cuLine: Promise<void> = Promise.resolve();

function spend(method?: string): Promise<void> {
  const cost = CU[method ?? ""] ?? 26;
  cuLine = cuLine.then(async () => {
    const refill = () => {
      const now = Date.now();
      cuLeft = Math.min(CU_BURST, cuLeft + ((now - cuAt) / 1000) * CU_RATE);
      cuAt = now;
    };
    refill();
    if (cuLeft < cost) {
      await new Promise((r) => setTimeout(r, ((cost - cuLeft) / CU_RATE) * 1000));
      refill();
    }
    cuLeft -= cost;
  });
  return cuLine;
}

// GeckoTerminal is the slowest source by far, so the token being scanned goes before anything nice-to-have.
const geckoWaiting: { go: () => void; low: boolean }[] = [];
let geckoBusy = false;
function geckoTurn(low: boolean): Promise<void> {
  return new Promise((go) => {
    geckoWaiting.push({ go, low });
    if (geckoBusy) return;
    geckoBusy = true;
    const next = () => {
      if (!geckoWaiting.length) return void (geckoBusy = false);
      const i = geckoWaiting.findIndex((w) => !w.low);
      geckoWaiting.splice(Math.max(0, i), 1)[0].go();
      setTimeout(next, HOST_GAP["api.geckoterminal.com"]);
    };
    next();
  });
}

async function pace(host: string, low = false) {
  if (host === "api.geckoterminal.com") return geckoTurn(low);
  const gap = HOST_GAP[host] ?? (host.endsWith("blockscout.com") ? 120 : 0);
  if (!gap) return;
  const prev = hostQueues.get(host) ?? Promise.resolve();
  const next = prev.then(() => new Promise<void>((r) => setTimeout(r, gap)));
  hostQueues.set(host, next.catch(() => undefined));
  await prev;
}

export class HttpError extends Error {
  constructor(
    public status: number,
    public url: string,
    message?: string,
  ) {
    super(message ?? `HTTP ${status} for ${redact(url)}`);
  }
}

function redact(url: string) {
  return url.replace(/(apikey|api_key|key)=[^&]+/gi, "$1=***").replace(/\/v2\/[A-Za-z0-9_-]{20,}/, "/v2/***");
}

export interface FetchOpts {
  method?: "GET" | "POST";
  body?: unknown;
  headers?: Record<string, string>;
  /** Cache TTL in seconds. 0 disables. */
  ttl?: number;
  timeoutMs?: number;
  retries?: number;
  /** Return raw text instead of JSON. */
  text?: boolean;
  maxBytes?: number;
  /** Nice to have: waits behind everything else on a slow source and isn't retried there. */
  low?: boolean;
}

const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36";

export async function fetchJson<T = any>(url: string, opts: FetchOpts = {}): Promise<T> {
  const { method = "GET", body, ttl = 60, timeoutMs = 15000, retries = 1 } = opts;
  const key = `${method} ${url} ${body ? JSON.stringify(body) : ""}`;
  if (ttl > 0) {
    const hit = cache.get(key);
    if (hit && hit.expires > Date.now()) return hit.value as T;
  }
  const host = new URL(url).host;
  let lastErr: unknown;
  // GeckoTerminal's free limit resets per minute: on a 429 wait it out instead of giving up
  const gecko = host === "api.geckoterminal.com";
  // Alchemy limits per second and a scan bursts: back off and carry on, or whole checks go missing
  const alchemy = host.endsWith(".g.alchemy.com");
  let tries = gecko && !opts.low ? Math.max(retries, 3) : retries;
  for (let attempt = 0; attempt <= tries; attempt++) {
    if (alchemy) await spend((body as { method?: string } | undefined)?.method);
    else await pace(host, opts.low);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        method,
        signal: ctrl.signal,
        headers: {
          accept: opts.text ? "text/html,*/*" : "application/json",
          // Honest UA for APIs (WAFs block fake browser UAs without browser headers); browser UA for websites.
          "user-agent": opts.text ? UA : "larps.ink/0.1 (local rug checker)",
          ...(body ? { "content-type": "application/json" } : {}),
          ...opts.headers,
        },
        body: body ? JSON.stringify(body) : undefined,
        redirect: "follow",
        cache: "no-store",
      });
      if (res.status === 429 || res.status >= 500) {
        lastErr = new HttpError(res.status, url);
        if (alchemy && res.status === 429) tries = Math.max(tries, 4);
        if (attempt === tries) break;
        await new Promise((r) => setTimeout(r, (gecko && res.status === 429 ? 5000 : 800) * (attempt + 1)));
        continue;
      }
      if (!res.ok) throw new HttpError(res.status, url);
      let value: unknown;
      if (opts.text) {
        const buf = await res.arrayBuffer();
        const max = opts.maxBytes ?? 1_500_000;
        value = new TextDecoder().decode(buf.byteLength > max ? buf.slice(0, max) : buf);
        (value as any) = { text: value, finalUrl: res.url, status: res.status };
      } else {
        value = await res.json();
      }
      if (ttl > 0) {
        if (cache.size > MAX_CACHE) cache.delete(cache.keys().next().value as string);
        cache.set(key, { value, expires: Date.now() + ttl * 1000 });
      }
      return value as T;
    } catch (e) {
      lastErr = e;
      if (e instanceof HttpError) throw e;
    } finally {
      clearTimeout(timer);
    }
  }
  if (lastErr instanceof Error && lastErr.name === "AbortError") throw new Error(`Timeout for ${redact(url)}`);
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

/** Run promise-returning fns with limited concurrency, keeping order. Failures become undefined. */
export async function pool<T, R>(items: T[], limit: number, fn: (item: T, i: number) => Promise<R>): Promise<(R | undefined)[]> {
  const out: (R | undefined)[] = new Array(items.length);
  let i = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) {
      const idx = i++;
      try {
        out[idx] = await fn(items[idx], idx);
      } catch {
        out[idx] = undefined;
      }
    }
  });
  await Promise.all(workers);
  return out;
}

export function errMsg(e: unknown) {
  return e instanceof Error ? e.message : String(e);
}
