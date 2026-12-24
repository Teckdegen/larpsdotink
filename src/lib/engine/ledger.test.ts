import { describe, expect, it } from "vitest";
import type { ContractSecurity, DevInfo, FundingTrace, HolderAnalysis, LaunchHistory, LaunchInfo } from "../types";
import { ledger } from "./ledger";
import { scoreDev, scoreHolders } from "./score";

const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));
const sum = (f: { points?: number }[]) => f.reduce((a, x) => a + (x.points ?? 0), 0);

const launch: LaunchInfo = { direct: true, launchBuy: { eth: 0.2, tokens: 6e7, percentSupply: 6 }, exit: { back: 60 }, owner: "0xabcdef0123", mintable: true };
const holders = {
  top10ExInfra: 25, devPercent: 6, clusters: [{ id: 1, funder: "0xabc", members: ["a", "b"], percent: 6.7 }], linkedPercent: 6.7,
  earlyBuyers: [], holders: [], holderCount: 12, sniperHeldPercent: 6,
} as unknown as HolderAnalysis;

describe("score breakdown", () => {
  it("gives each change to the finding pushed right after it", () => {
    let s = 70;
    const f = ledger(() => s);
    f.push({ severity: "info", area: "dev", text: "a" });
    s -= 20;
    f.push({ severity: "red", area: "dev", text: "b" });
    expect(f.map((x) => x.points)).toEqual([0, -20]);
  });
  it("holder points add up to the holder score", () => {
    for (const [h, sec] of [[holders, undefined], [undefined, undefined], [holders, { sellTax: 0.2, mintable: true }], [holders, { honeypot: true }]] as [HolderAnalysis | undefined, ContractSecurity | undefined][]) {
      const r = scoreHolders(h, sec, ["Possible impersonation"], launch);
      expect(clamp(70 + sum(r.findings))).toBe(r.score);
    }
  });
  it("dev points add up to the dev score", () => {
    const launches = { total: 3, launches: [{ address: "0x1", chain: "base", status: "DEAD" }, { address: "0x2", chain: "base", status: "ALIVE" }] } as unknown as LaunchHistory;
    const trace = { nodes: [{ depth: 0, fundAt: new Date().toISOString() }] } as unknown as FundingTrace;
    const dev = { soldPercent: 30, receivedTokens: 5, goplusFlags: [], flagged: false } as unknown as DevInfo;
    const r = scoreDev(dev, launches, trace, "0x9");
    expect(r.score).toBeLessThan(70);
    expect(clamp(70 + sum(r.findings))).toBe(r.score);
  });
});
