import { describe, expect, it } from "vitest";
import { scoreLaunch } from "../engine/score";
import { decodeResults, decodeString, encodeCalls, word } from "./ink";
import { launchBuyOf, parseMeta } from "./pads";

const T = "0x" + "1".repeat(40);
const DEV = "0x" + "2".repeat(40);
const POOL = "0x" + "3".repeat(40);
const TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const move = (from: string, to: string, n: bigint) => ({ address: T, topics: [TRANSFER, "0x" + word(from), "0x" + word(to)], data: "0x" + word(n), blockNumber: "0x1", transactionHash: "0x1" });

describe("reading Ink", () => {
  it("packs calls the way the multicall contract expects", () => {
    const d = encodeCalls([{ to: T, data: "0x06fdde03" }]);
    // selector, offset, count, first offset, then: target, allowFailure, bytes offset, length, padded data
    expect(d).toBe("0x82ad56cb" + word(32) + word(1) + word(32) + word(T) + word(1) + word(96) + word(4) + "06fdde03".padEnd(64, "0"));
  });
  it("keeps a failed call separate from an empty one", () => {
    const ok = word(1) + word(64) + word(32) + word(7);
    const bad = word(0) + word(64) + word(0);
    const hex = "0x" + word(32) + word(2) + word(64) + word(64 + ok.length / 2) + ok + bad;
    expect(decodeResults(hex)).toEqual(["0x" + word(7), undefined]);
  });
  it("reads a token name and drops invisible characters", () => {
    const raw = Buffer.from("Fl\u200bink\n");
    expect(decodeString("0x" + word(32) + word(raw.length) + raw.toString("hex").padEnd(64, "0"))).toBe("Flink");
    expect(decodeString("0x")).toBe("");
  });
});

describe("launch details", () => {
  it("measures the dev's own buy inside the launch", () => {
    const supply = 10n ** 27n;
    const rc = { logs: [move("0x" + "0".repeat(40), POOL, supply), move(POOL, DEV, supply / 20n)] };
    expect(launchBuyOf(rc, T, [DEV], 1e9, 18)).toMatchObject({ tokens: 5e7, percentSupply: 5, recipient: DEV });
    expect(launchBuyOf({ logs: rc.logs.slice(0, 1) }, T, [DEV], 1e9, 18)).toBeUndefined();
  });
  it("takes links from the token's own page but never odd schemes", () => {
    const m = parseMeta(JSON.stringify({ description: "hi", image: "javascript:alert(1)", twitter: "@flink_perps", website: "javascript:alert(1)", telegram: "file:///etc/passwd" }));
    expect(m.image).toBeUndefined();
    expect(m.links).toEqual([{ type: "twitter", url: "https://x.com/flink_perps" }]);
    expect(parseMeta("<html>").links).toEqual([]);
  });
  it("only calls liquidity locked when the code was checked", () => {
    const green = (l: Parameters<typeof scoreLaunch>[0]) => scoreLaunch(l).findings.some((f) => f.severity === "green" && /liquidity/.test(f.text));
    expect(green({ pad: "Hookit", locked: "code", direct: false })).toBe(true);
    expect(green({ pad: "Krakt", locked: "claim", direct: false })).toBe(false);
    expect(green({ pad: "Sentry", direct: false })).toBe(false);
  });
});
