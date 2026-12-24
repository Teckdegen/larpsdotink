import { describe, expect, it } from "vitest";
import { trendingRows } from "./trending";

const A = "0x" + "a".repeat(40);
const B = "0x" + "b".repeat(40);
const KBTC = "0x73e0c0d45e048d25fc26fa3159b0aa04bfa4db98";
const pool = (addr: string, vol: string, liq = "50000") => ({
  attributes: { fdv_usd: "900", market_cap_usd: null, reserve_in_usd: liq, volume_usd: { h24: vol }, price_change_percentage: { h1: "1", h6: "-2", h24: "50" } },
  relationships: { base_token: { data: { id: `ink_${addr}` } } },
});
const info = [A, B, KBTC].map((a) => ({ id: `ink_${a}`, attributes: { address: a, name: "N", symbol: "$SYM", image_url: "missing.png" } }));

describe("trending tokens", () => {
  it("lists a token once and adds up its pools", () => {
    const r = trendingRows([pool(A, "10"), pool(B, "5"), pool(A, "7")], info);
    expect(r.map((x) => x.address)).toEqual([A, B]);
    expect(r[0]).toMatchObject({ volume24h: 17, symbol: "SYM", marketCap: 900, image: undefined, change: { h1: 1, h6: -2, h24: 50 } });
  });
  it("leaves out wrapped coins and pools with almost no money in them", () => {
    expect(trendingRows([pool(KBTC, "10"), pool(A, "10", "300")], info)).toEqual([]);
  });
});
