"use client";
import type { TokenReport } from "@/lib/types";
import { StatRow, money } from "./Uni";

/** Have normal wallets managed to sell, and what does getting in and out cost? */
export function ExitCheck({ r }: { r: TokenReport }) {
  const x = r.traders?.exits;
  const l = r.token.launch;
  if (!x && !l?.exit) return null;
  const back = l?.exit?.back;
  const { marketCap, liquidityUsd } = r.token.market;
  const top10 = r.holders && marketCap ? (r.holders.top10ExInfra / 100) * marketCap : undefined;
  const heavy = top10 !== undefined && liquidityUsd ? top10 / liquidityUsd : undefined;
  const stuck = Boolean(x && x.buyers >= 30 && x.sellers === 0);
  return (
    <section>
      <h2 className="font-sans text-[24px] font-bold tracking-[-0.035em]">Can you get out?</h2>
      <div className="mt-4">
        <StatRow
          items={[
            { k: "Buyers who sold", v: x ? `${x.sellers.toLocaleString()} of ${x.buyers.toLocaleString()}` : "not read", tone: stuck ? "red" : x && x.sellers >= 10 ? "green" : undefined },
            { k: "$100 in and out", v: l?.blocked ? "can't sell" : back !== undefined ? `$${back.toFixed(2)} back` : "—", tone: l?.blocked || (back !== undefined && back < 85) ? "red" : undefined },
            { k: "Top 10 bags", v: money(top10) },
            { k: "Bags vs liquidity", v: heavy !== undefined ? `${heavy.toFixed(1)}x` : "—", tone: heavy !== undefined && heavy >= 3 ? "red" : undefined },
          ]}
        />
      </div>
      <p className="mt-3 font-sans text-[13.5px] text-[var(--muted)]">Dev and linked wallets aren&apos;t counted as buyers. The $100 is priced on a small trade, bigger ones lose more.</p>
    </section>
  );
}
