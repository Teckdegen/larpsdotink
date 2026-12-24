"use client";
import { useRef, useState } from "react";

const BANDS = [
  { to: 30, c: "#e0331f", t: "Likely a rug", s: "Several things don't add up." },
  { to: 50, c: "#f08a24", t: "Sketchy", s: "More bad signs than good ones." },
  { to: 70, c: "#ffd23f", t: "Mixed signals", s: "Some of it checks out, some doesn't." },
  { to: 101, c: "#2fae6b", t: "Looks legit", s: "Nothing big got flagged. Still do your own research." },
];
const CX = 300;
const CY = 300;
const R = 236;
const pt = (score: number, r: number) => {
  const a = Math.PI * (1 - score / 100);
  return [CX + Math.cos(a) * r, CY - Math.sin(a) * r];
};
const arc = (a: number, b: number) => {
  const [x0, y0] = pt(a, R);
  const [x1, y1] = pt(b, R);
  return `M${x0.toFixed(1)} ${y0.toFixed(1)}A${R} ${R} 0 0 1 ${x1.toFixed(1)} ${y1.toFixed(1)}`;
};

/** The score as a meter you can swing yourself: same bands the real verdicts use. */
export function VerdictDial() {
  const [v, setV] = useState(24);
  const svg = useRef<SVGSVGElement>(null);
  const band = BANDS.find((b) => v < b.to)!;
  const aim = (e: React.PointerEvent) => {
    const b = svg.current?.getBoundingClientRect();
    if (!b) return;
    const x = ((e.clientX - b.left) / b.width) * 600 - CX;
    const y = CY - ((e.clientY - b.top) / b.height) * 330;
    const a = Math.atan2(Math.max(0, y), x);
    setV(Math.round((1 - a / Math.PI) * 100));
  };
  return (
    <div className="mx-auto grid max-w-[1040px] items-center gap-8 px-4 py-20 sm:px-6 sm:py-24 lg:grid-cols-[1.15fr_1fr] lg:gap-14">
      <svg
        ref={svg}
        viewBox="0 0 600 330"
        className="w-full cursor-grab touch-pan-y select-none active:cursor-grabbing"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          aim(e);
        }}
        onPointerMove={(e) => e.buttons && aim(e)}
        aria-hidden
      >
        <path d={arc(0, 100)} fill="none" stroke="#0c0f14" strokeWidth="78" />
        {BANDS.map((b, i) => (
          <path key={b.t} d={arc(i ? BANDS[i - 1].to + 0.5 : 0.7, Math.min(99.3, b.to - 0.5))} fill="none" stroke={b.c} strokeWidth="68" />
        ))}
        <g style={{ transform: `rotate(${v * 1.8}deg)`, transformOrigin: `${CX}px ${CY}px`, transition: "transform .35s cubic-bezier(.3,1.7,.5,1)" }}>
          <path d={`M${CX} ${CY - 13}L${CX - 214} ${CY}L${CX} ${CY + 13}Z`} fill="#0c0f14" />
        </g>
        <circle cx={CX} cy={CY} r="26" fill="#0c0f14" />
        <circle cx={CX} cy={CY} r="9" fill="#c4dcff" />
      </svg>
      <div className="text-center lg:text-left">
        <div className="text-[92px] font-extrabold leading-none tracking-[-0.06em] sm:text-[104px]">{v}</div>
        <h2 className="mt-1 text-[36px] font-extrabold leading-tight tracking-[-0.045em] sm:text-[42px]">{band.t}</h2>
        <p className="mt-2 min-h-[56px] text-[17px] font-semibold text-[#364254] sm:text-[19px]">{band.s}</p>
        <input type="range" min={0} max={100} value={v} onChange={(e) => setV(Number(e.target.value))} aria-label="Try a score" aria-valuetext={`${v}, ${band.t}`} className="mt-4 h-2 w-full max-w-[340px] cursor-pointer accent-[#0c0f14]" />
      </div>
    </div>
  );
}
