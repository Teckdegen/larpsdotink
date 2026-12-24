"use client";
import { useEffect, useRef } from "react";

const ROWS = [
  { k: "Dev", t: "Past rugs, on every chain we can read", c: "#e0331f", wild: 1, beat: 0.9 },
  { k: "Holders", t: "Snipers, bundles and wallets funded together", c: "#1d63ed", wild: 0.55, beat: 0.6 },
  { k: "Money", t: "Who took profit, and whether you can sell", c: "#0c0f14", wild: 0.75, beat: 0.75 },
  { k: "Code", t: "Is the site, the GitHub and the app real", c: "#14804a", wild: 0.16, beat: 0.5 },
];

/** Four pens on one sheet, one for each thing a scan reads. Each only draws while it is on screen. */
export function Channels() {
  return (
    <div className="strip">
      {ROWS.map((r, i) => (
        <div key={r.k} className={`grid items-center sm:grid-cols-[minmax(270px,38%)_1fr] ${i ? "border-t-[3px] border-[#0c0f14]" : ""}`}>
          <div className="px-5 pt-6 text-left sm:px-8 sm:py-6">
            <h3 className="text-[34px] font-extrabold leading-none tracking-[-0.045em] sm:text-[38px]">{r.k}</h3>
            <p className="mt-2 text-[16px] font-semibold text-[#434f60] sm:text-[18px]">{r.t}</p>
          </div>
          <Pen {...r} seed={i * 777} />
        </div>
      ))}
    </div>
  );
}

function Pen({ c, wild, beat, seed }: { c: string; wild: number; beat: number; seed: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    const g = cv?.getContext("2d");
    if (!cv || !g) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let at = seed + 900;
    let last = 0;
    let frame = 0;
    const y = (x: number, h: number) => {
      const burst = Math.max(0, Math.sin(x * 0.0125 * beat) - 0.45) / 0.55;
      const shake = Math.sin(x * 0.31) * 0.6 + Math.sin(x * 0.47 + 1.3) * 0.4;
      return h / 2 + Math.sin(x * 0.04) * 3 + burst * shake * wild * h * 0.42;
    };
    const draw = () => {
      const W = cv.clientWidth;
      const H = cv.clientHeight;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) {
        cv.width = Math.round(W * dpr);
        cv.height = Math.round(H * dpr);
      }
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, W, H);
      const cell = 28;
      g.lineWidth = 1;
      g.strokeStyle = "rgba(29,99,237,.1)";
      g.beginPath();
      for (let x = cell - (at % cell); x < W; x += cell) (g.moveTo(x, 0), g.lineTo(x, H));
      for (let v = cell; v < H; v += cell) (g.moveTo(0, v), g.lineTo(W, v));
      g.stroke();
      const end = W - 34;
      g.strokeStyle = c;
      g.lineWidth = 3.2;
      g.lineJoin = "round";
      g.beginPath();
      g.moveTo(0, y(at - end, H));
      for (let x = 2.5; x < end; x += 2.5) g.lineTo(x, y(at - end + x, H));
      g.lineTo(end, y(at, H));
      g.stroke();
      g.fillStyle = "#0c0f14";
      g.beginPath();
      g.arc(end, y(at, H), 7, 0, Math.PI * 2);
      g.fill();
    };
    const tick = (now: number) => {
      at += (Math.min(50, now - (last || now)) / 1000) * 90;
      last = now;
      draw();
      frame = requestAnimationFrame(tick);
    };
    const size = new ResizeObserver(draw);
    size.observe(cv);
    const seen = new IntersectionObserver(([e]) => {
      cancelAnimationFrame(frame);
      last = 0;
      if (e.isIntersecting && !still) frame = requestAnimationFrame(tick);
    });
    seen.observe(cv);
    return () => {
      cancelAnimationFrame(frame);
      size.disconnect();
      seen.disconnect();
    };
  }, [c, wild, beat, seed]);
  return <canvas ref={ref} aria-hidden className="block h-[110px] w-full sm:h-[124px]" />;
}
