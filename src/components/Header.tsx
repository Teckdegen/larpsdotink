"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Search, X } from "lucide-react";
import { GlassSearch } from "./SearchBar";
import { LarpsMark } from "./Shapes";
import { TrendingChips } from "./Trending";

export function Header() {
  const path = usePathname();
  const home = path === "/";
  // token and wallet pages draw their own dashboard top bar
  const [open, setOpen] = useState(false);

  // close on navigation
  useEffect(() => setOpen(false), [path]);

  // ⌘K / Ctrl+K opens, Esc closes
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k" && !home) {
        e.preventDefault();
        setOpen(true);
      }
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [home]);

  return (
    <>
      <header className="relative z-30">
        <div className={`mx-auto flex h-[76px] ${home ? "max-w-[1040px]" : "max-w-[1120px]"} items-center gap-4 px-4 sm:px-6`}>
          <Link href="/" className="flex shrink-0 items-center" aria-label="larps.ink home">
            <LarpsMark size={54} />
          </Link>
          {!home && (
            <button
              onClick={() => setOpen(true)}
              aria-label="Search tokens and dev wallets"
              title="Search  ⌘K"
              className="pill ml-auto h-11 px-5 font-sans text-[15px]"
            >
              <Search size={16} /> Search
            </button>
          )}
        </div>
      </header>

      <SearchModal open={open} onClose={() => setOpen(false)} />
    </>
  );
}

export function SearchModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);
  return (
    <>
      {open && (
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-[#e8eef7]/80 px-4 pt-[16vh] backdrop-blur-xl" onMouseDown={() => onClose()}>
          <div className="rise w-full max-w-[640px]" onMouseDown={(e) => e.stopPropagation()}>
            <div className="mb-3 flex justify-end">
              <button onClick={() => onClose()} aria-label="Close" className="pill h-10 w-10 justify-center">
                <X size={17} />
              </button>
            </div>
            <GlassSearch />
            <TrendingChips />
          </div>
        </div>
      )}
    </>
  );
}
