"use client";
import { usePathname } from "next/navigation";

/** Flat light blue behind the whole landing. Other pages draw their own band behind the title. */
export function Backdrop() {
  if (usePathname() !== "/") return null;
  return <div aria-hidden className="pointer-events-none fixed inset-0 z-0 bg-[#c4dcff]" />;
}
