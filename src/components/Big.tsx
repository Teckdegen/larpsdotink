import type { ReactNode } from "react";
import { INK_PULSE } from "@/lib/logo";

/** The ink pulse, sized to sit inside a line of text. */
export function Pulse({ color = "#1d63ed" }: { color?: string }) {
  return (
    <svg viewBox="0 4 100 92" aria-hidden className="mx-[.08em] inline-block h-[.92em] w-auto align-[-.14em]">
      <path d={INK_PULSE} fill={color} />
    </svg>
  );
}

/** A section's giant centred headline. */
export function Big({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <h2 className={`mx-auto max-w-[1080px] text-balance px-4 text-center text-[clamp(42px,7vw,88px)] font-semibold leading-[1.06] tracking-[-0.045em] ${className}`}>{children}</h2>;
}
