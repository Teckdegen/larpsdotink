import { describe, expect, it } from "vitest";
import type { ExplorerTokenTx } from "../sources/explorer";
import { collapseRouters } from "./swaps";
import type { TraderPnl } from "../types";
import { tieSummary } from "../ties";
import { computePnl, insiderProfitOf, priceLookup, tieTraders } from "./traders";

const POOL = "0x000000000004444c5dc75cb358380d2e3de08a90";
const isInfra = (a: string) => a === POOL;
const tx = (hash: string, from: string, to: string, tokens: number, at: number): ExplorerTokenTx => ({
  hash,
  blockNumber: String(at),
  timeStamp: String(at),
  from,
  to,
  value: String(BigInt(Math.round(tokens)) * 10n ** 18n),
  tokenDecimal: "18",
  contractAddress: "0xtoken",
});

describe("price lookup", () => {
  const p = priceLookup([[1000, 1], [1060, 2]], [[0, 5]]);
  it("uses the nearest minute candle", () => expect(p(1050)).toBe(2));
  it("falls back to the hour candle when no minute is close", () => expect(p(2000)).toBe(5));
});

describe("trader pnl", () => {
  it("prices buys and sells and values what is still held", () => {
    const t = [tx("a", POOL, "0xw", 100, 1000), tx("b", "0xw", POOL, 50, 1060)];
    const { wallets, swaps } = computePnl(t, priceLookup([[1000, 1], [1060, 3]], []), { isInfra, dev: new Set(), priceNow: 2 });
    const w = wallets.find((x) => x.address === "0xw");
    expect(swaps).toBe(2);
    expect(w).toMatchObject({ buyUsd: 100, sellUsd: 150, holdTokens: 50, holdUsd: 100, pnlUsd: 150 });
  });

  it("credits the real buyer behind an aggregator", () => {
    const raw = [tx("a", POOL, "0xagg", 100, 1000), tx("a", "0xagg", "0xuser", 100, 1000)];
    const t = collapseRouters(raw, isInfra);
    expect(t).toHaveLength(1);
    const { wallets } = computePnl(t, () => 1, { isInfra, dev: new Set(), priceNow: 1 });
    expect(wallets.find((x) => x.address === "0xuser")?.buys).toBe(1);
    expect(wallets.find((x) => x.address === "0xagg")).toBeUndefined();
  });

  it("tracks tokens that arrive by plain transfer", () => {
    const t = [tx("a", POOL, "0xsrc", 300, 1000), tx("b", "0xsrc", "0xr1", 100, 1010), tx("c", "0xr1", POOL, 100, 1020)];
    const { wallets } = computePnl(t, () => 1, { isInfra, dev: new Set(), priceNow: 1 });
    const r1 = wallets.find((x) => x.address === "0xr1");
    expect(r1).toMatchObject({ receivedTokens: 100, receivedFrom: "0xsrc", buys: 0, sells: 1, pnlUsd: 0 });
  });

  it("prices the launch buy at what the dev paid, not the pumped first candle", () => {
    const t = [tx("a", POOL, "0xdev", 100, 1000), tx("b", "0xdev", POOL, 100, 1060)];
    const { wallets } = computePnl(t, () => 10, { isInfra, dev: new Set(["0xdev"]), priceNow: 10, launchBuy: { wallet: "0xdev", usd: 50 } });
    expect(wallets.find((x) => x.address === "0xdev")).toMatchObject({ buyUsd: 50, sellUsd: 1000, pnlUsd: 950 });
  });

  it("doesn't count a burn as a sale", () => {
    const dead = "0x000000000000000000000000000000000000dead";
    const t = [tx("a", POOL, "0xdev", 100, 1000), tx("b", "0xdev", dead, 100, 1060)];
    const { wallets, devTrades } = computePnl(t, () => 5, { isInfra: (a) => isInfra(a) || a === dead, dev: new Set(["0xdev"]), priceNow: 5 });
    expect(wallets.find((x) => x.address === "0xdev")).toMatchObject({ sells: 0, pnlUsd: 0 });
    expect(devTrades).toHaveLength(1);
    expect(devTrades[0].tokens).toBeGreaterThan(0);
    expect(devTrades[0].hash).toBeTruthy();
  });

  it("doesn't call moving tokens to another wallet a loss, and keeps their cost for whoever sells", () => {
    const t = [tx("a", POOL, "0xdev", 100, 1000), tx("b", "0xdev", "0xalt", 100, 1010), tx("c", "0xalt", POOL, 100, 1060)];
    const { wallets } = computePnl(t, priceLookup([[1000, 1], [1060, 3]], []), { isInfra, dev: new Set(["0xdev"]), priceNow: 3 });
    expect(wallets.find((x) => x.address === "0xdev")?.pnlUsd).toBe(0);
    expect(wallets.find((x) => x.address === "0xalt")?.pnlUsd).toBe(200);
  });

  it("counts the dev's profit from selling even when the bag they kept is down", () => {
    // buys 100 at $10, sells 20 at $30 (+$400), the other 80 fall to $1 (-$720 on paper)
    const t = [tx("a", POOL, "0xdev", 100, 1000), tx("b", "0xdev", POOL, 20, 1060)];
    const { wallets } = computePnl(t, priceLookup([[1000, 10], [1060, 30]], []), { isInfra, dev: new Set(["0xdev"]), priceNow: 1 });
    expect(wallets.find((x) => x.address === "0xdev")).toMatchObject({ realizedUsd: 400, pnlUsd: -320 });
    expect(insiderProfitOf(wallets)).toBe(400);
  });

  it("doesn't call a sale at a loss profit", () => {
    const t = [tx("a", POOL, "0xdev", 100, 1000), tx("b", "0xdev", POOL, 100, 1060)];
    const { wallets } = computePnl(t, priceLookup([[1000, 10], [1060, 2]], []), { isInfra, dev: new Set(["0xdev"]), priceNow: 2 });
    expect(insiderProfitOf(wallets)).toBe(0);
  });
});

describe("who a top trader is tied to", () => {
  const t = (address: string, more: Partial<TraderPnl> = {}) => ({ address, buys: 1, sells: 1, boughtTokens: 100, soldTokens: 100, buyUsd: 1, sellUsd: 2, holdTokens: 0, holdUsd: 0, pnlUsd: 1, ...more }) as TraderPnl;
  const ctx = (more = {}) => ({ dev: new Set(["0xdev"]), devFunders: [], personal: new Set(["0xdev"]), ...more });

  it("names the dev when the dev funded the trader", () => {
    const w = [t("0xa", { funder: "0xdev", fundTx: "0xproof" })];
    tieTraders(w, ctx());
    expect(w[0].ties?.[0]).toMatchObject({ kind: "dev", to: ["0xdev"], tx: "0xproof" });
    expect(w[0].role).toBe("linked");
    expect(tieSummary(w)).toBe("1 to the dev");
  });

  it("never ties traders through an exchange or bridge", () => {
    const w = [t("0xa", { funder: "0xexchange" }), t("0xb", { funder: "0xexchange" })];
    tieTraders(w, ctx());
    expect(w.flatMap((x) => x.ties ?? [])).toHaveLength(0);
    expect(tieSummary(w)).toBe("");
  });

  it("ties traders to each other through a private wallet, without blaming the dev", () => {
    const w = [t("0xa", { funder: "0xfriend" }), t("0xb", { funder: "0xfriend" })];
    tieTraders(w, ctx({ personal: new Set(["0xdev", "0xfriend"]) }));
    expect(tieSummary(w)).toBe("2 to each other");
    expect(w[0].role).toBeUndefined();
  });

  it("doesn't count buying in the same block as a tie", () => {
    const group = (reason: string) => ({ holders: { holders: [], clusters: [{ id: 1, funder: "", members: ["0xa", "0xb"], percent: 3, reasons: [reason] }] } });
    const w = [t("0xa")];
    tieTraders(w, ctx(group("bought in the same launch block")));
    expect(w[0].ties).toHaveLength(0);
    tieTraders(w, ctx(group("one holder funded another")));
    expect(w[0].ties?.[0]).toMatchObject({ kind: "group", to: ["0xb"] });
    // "0x" is nobody's confirmed private wallet
    tieTraders(w, ctx(group("same funder 0x12…34")));
    expect(w[0].ties).toHaveLength(0);
  });
});
