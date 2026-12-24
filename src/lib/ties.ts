import type { TraderPnl, TraderTie } from "./types";

/** "2 to the dev, 3 to other holders": each trader counted once, by its strongest tie. */
export function tieSummary(top: Pick<TraderPnl, "ties">[]): string {
  const n = (k: TraderTie["kind"][]) => top.filter((w) => w.ties?.[0] && k.includes(w.ties[0].kind)).length;
  const parts = [
    [n(["dev"]), "to the dev"],
    [n(["group", "holder"]), "to other holders"],
    [n(["trader"]), "to each other"],
  ] as const;
  return parts.filter(([c]) => c).map(([c, t]) => `${c} ${t}`).join(", ");
}
