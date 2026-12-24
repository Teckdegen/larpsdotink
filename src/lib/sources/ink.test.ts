import { describe, expect, it } from "vitest";
import { inkTime } from "./ink";

describe("block times on Ink", () => {
  it("counts one second per block back from the newest", () => {
    const head = { block: 1000, time: 1_700_001_000 };
    expect(inkTime(1000, head)).toBe(new Date(1_700_001_000_000).toISOString());
    expect(inkTime(400, head)).toBe(new Date(1_700_000_400_000).toISOString());
  });
});
