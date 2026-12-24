"use client";
import { useEffect, useRef } from "react";

/** Things every launch says. `lie` decides whether the needle stays calm or goes wild. */
const CLAIMS: { t: string; lie: boolean }[] = [
  { t: "Dev never sells", lie: true },
  { t: "Liquidity is locked", lie: false },
  { t: "Fair launch, no snipers", lie: true },
  { t: "Big partnership soon", lie: true },
  { t: "Code is public", lie: false },
  { t: "First token I ever made", lie: true },
  { t: "Holders are spread out", lie: false },
  { t: "100% organic volume", lie: true },
];

const INK = "#1d63ed";
const RED = "#e0331f";
const GREEN = "#14804a";
const BLACK = "#0c0f14";
const SPEED = 105; // px a second
const STEP = 2.5;

/** A lie detector writing in ink: claims roll under the needle and the line gives the larps away. Typing makes it twitch. */
export function Polygraph() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = ref.current;
    const g = cv?.getContext("2d");
    if (!cv || !g) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const font = getComputedStyle(document.body).fontFamily;
    let W = 0;
    let H = 0;
    let frame = 0;
    let last = 0;
    let jolts: number[] = [];

    const gap = () => (W < 640 ? 300 : 400);
    // where the paper is under the needle; starts with a few claims already read
    let at = 2.62 * 400;

    const claim = (i: number) => CLAIMS[((i % CLAIMS.length) + CLAIMS.length) % CLAIMS.length];
    /** How hard the needle is shaking at this spot on the paper, 0 to 1. */
    const lieAt = (x: number) => {
      const i = Math.round(x / gap());
      if (!claim(i).lie) return 0;
      const d = (x - i * gap()) / (gap() * 0.17);
      return Math.exp(-d * d);
    };
    const inkAt = (x: number) => {
      const calm = Math.sin(x * 0.045) * 3 + Math.sin(x * 0.017) * 4;
      let wild = lieAt(x);
      for (const j of jolts) wild += 0.42 * Math.exp(-(((x - j) / 16) ** 2));
      const shake = Math.sin(x * 0.31) * 0.62 + Math.sin(x * 0.47 + 1.3) * 0.38 + Math.sin(x * 0.12) * 0.18;
      return calm + Math.min(1.1, wild) * shake * H * 0.27;
    };

    const draw = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, W, H);
      const needle = W * (W < 640 ? 0.74 : 0.68);
      const mid = H * 0.64;
      const left = at - needle; // paper position at the left edge

      // ruled paper
      const cell = 28;
      g.lineWidth = 1;
      for (let x = -(((left % cell) + cell) % cell), n = Math.floor(left / cell); x < W; x += cell, n++) {
        g.strokeStyle = n % 5 === 0 ? "rgba(29,99,237,.2)" : "rgba(29,99,237,.075)";
        g.beginPath();
        g.moveTo(x, 0);
        g.lineTo(x, H);
        g.stroke();
      }
      g.strokeStyle = "rgba(29,99,237,.075)";
      for (let y = cell; y < H; y += cell) {
        g.beginPath();
        g.moveTo(0, y);
        g.lineTo(W, y);
        g.stroke();
      }

      // the ink, up to the needle
      g.lineJoin = "round";
      g.lineCap = "round";
      g.lineWidth = W < 640 ? 3 : 3.5;
      let px = 0;
      let py = mid + inkAt(left);
      for (let x = STEP; x <= needle + STEP; x += STEP) {
        const sx = Math.min(x, needle);
        const y = mid + inkAt(left + sx);
        g.strokeStyle = lieAt(left + sx) > 0.12 ? RED : INK;
        g.beginPath();
        g.moveTo(px, py);
        g.lineTo(sx, y);
        g.stroke();
        px = sx;
        py = y;
      }

      // claims above the line; the verdict lands once the needle has passed
      const size = W < 640 ? 17 : 21;
      g.textAlign = "center";
      g.textBaseline = "middle";
      for (let i = Math.floor((left - 200) / gap()); i <= Math.ceil((left + W + 200) / gap()); i++) {
        const x = i * gap() - left;
        const c = claim(i);
        const read = Math.max(0, Math.min(1, (needle - x - gap() * 0.12) / 40));
        g.font = `700 ${size}px ${font}`;
        g.fillStyle = read > 0 ? BLACK : "#8a8f97";
        g.fillText(`“${c.t}”`, x, 34);
        if (read > 0) {
          const word = c.lie ? "larp" : "true";
          g.font = `800 ${size - 3}px ${font}`;
          const w = g.measureText(word).width + 24;
          g.save();
          g.globalAlpha = read;
          g.translate(x, 68);
          const s = 1.35 - 0.35 * read;
          g.scale(s, s);
          g.rotate(c.lie ? -0.07 : 0);
          g.fillStyle = c.lie ? RED : GREEN;
          g.beginPath();
          g.roundRect(-w / 2, -14, w, 28, 14);
          g.fill();
          g.fillStyle = "#fff";
          g.fillText(word, 0, 1);
          g.restore();
        }
      }

      // the needle
      const ax = needle + Math.min(230, W * 0.3);
      const ay = H + 26;
      g.strokeStyle = BLACK;
      g.lineWidth = 7;
      g.beginPath();
      g.moveTo(ax, ay);
      g.lineTo(needle + 9, py + 5);
      g.stroke();
      g.fillStyle = BLACK;
      g.beginPath();
      g.arc(needle, py, 9, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = lieAt(at) > 0.12 ? RED : INK;
      g.beginPath();
      g.arc(needle, py, 4.5, 0, Math.PI * 2);
      g.fill();
    };

    const size = () => {
      const old = W ? gap() : 400;
      W = cv.clientWidth;
      H = cv.clientHeight;
      at *= gap() / old;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      cv.width = W * dpr;
      cv.height = H * dpr;
      draw();
    };
    const tick = (now: number) => {
      at += (Math.min(50, now - (last || now)) / 1000) * SPEED;
      last = now;
      jolts = jolts.filter((j) => j > at - W - 60);
      draw();
      frame = requestAnimationFrame(tick);
    };
    const twitch = () => {
      jolts.push(at + 14);
    };

    const watch = new ResizeObserver(size);
    watch.observe(cv);
    document.fonts?.ready.then(() => still && draw());
    if (!still) {
      frame = requestAnimationFrame(tick);
      window.addEventListener("input", twitch);
    }
    return () => {
      cancelAnimationFrame(frame);
      watch.disconnect();
      window.removeEventListener("input", twitch);
    };
  }, []);

  return <canvas ref={ref} role="img" aria-label="A lie detector reading common token promises and marking each one true or larp" className="block h-[250px] w-full sm:h-[270px]" />;
}
