"use client";
import { useEffect, useRef } from "react";

// one beat of the logo's pulse: x across the beat, y from peak (-1) to trough (1)
const BEAT: [number, number][] = [[0, 0.02], [0.3, 0], [0.42, -1], [0.6, 1], [0.7, -0.16], [1, 0.02]];

/** The logo as a giant lie detector line, running behind the hero text. */
export function HeroInk() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    const g = cv?.getContext("2d");
    if (!cv || !g) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let t = 0;
    let last = 0;
    let frame = 0;
    const line = (W: number, H: number, o: { color: string; wide: number; mid: number; amp: number; beat: number; shift: number; drip: boolean }) => {
      g.strokeStyle = g.fillStyle = o.color;
      g.lineWidth = o.wide;
      g.lineJoin = g.lineCap = "round";
      const x0 = -(((o.shift % o.beat) + o.beat) % o.beat) - o.beat;
      const dot = (x: number, y: number, r: number) => {
        g.beginPath();
        g.arc(x, y, r, 0, Math.PI * 2);
        g.fill();
      };
      g.beginPath();
      for (let b = x0, first = true; b < W + o.beat; b += o.beat)
        for (const [px, py] of BEAT) {
          const x = b + px * o.beat;
          const y = o.mid * H + py * o.amp * H;
          if (first) (g.moveTo(x, y), (first = false));
          else g.lineTo(x, y);
        }
      g.stroke();
      if (!o.drip) return;
      for (let b = x0; b < W + o.beat; b += o.beat) {
        // ink hangs off the trough and the first corner, and spits off the peak
        for (const [px, py, len, k] of [[0.6, 1, 0.13, 0.5], [0.3, 0, 0.12, 0.36]]) {
          const x = b + px * o.beat;
          const y = o.mid * H + py * o.amp * H;
          const end = y + o.wide * 0.4 + H * len * (0.85 + 0.15 * Math.sin(t * 1.3 + px * 9));
          g.lineWidth = o.wide * k;
          g.beginPath();
          g.moveTo(x, y);
          g.lineTo(x, end);
          g.stroke();
          dot(x, end, o.wide * k * 0.68);
        }
        const x = b + 0.42 * o.beat;
        const y = o.mid * H - o.amp * H;
        dot(x + o.wide * 1.35, y - o.wide * 0.5, o.wide * 0.3);
        dot(x + o.wide * 2.1, y + o.wide * 0.2, o.wide * 0.17);
      }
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
      const s = Math.max(0.55, Math.min(1, W / 1100));
      line(W, H, { color: "#1650c9", wide: 120 * s, mid: 0.5, amp: 0.4, beat: 1250 * s, shift: 500 * s + t * 26, drip: false });
      line(W, H, { color: "#0c0f14", wide: 62 * s, mid: 0.52, amp: 0.3, beat: 1050 * s, shift: 250 * s + t * 62, drip: true });
    };
    const tick = (now: number) => {
      t += Math.min(50, now - (last || now)) / 1000;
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
  }, []);
  return <canvas ref={ref} aria-hidden className="absolute inset-0 h-full w-full" />;
}
