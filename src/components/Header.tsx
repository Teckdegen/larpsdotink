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

  // the logo and button turn light while they sit over a black section
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const check = () =>
      setDark([...document.querySelectorAll("[data-dark]")].some((el) => {
        const r = el.getBoundingClientRect();
        return r.top <= 42 && r.bottom >= 42;
      }));
    check();
    window.addEventListener("scroll", check, { passive: true });
    window.addEventListener("resize", check);
    return () => {
      window.removeEventListener("scroll", check);
      window.removeEventListener("resize", check);
    };
  }, [path]);

  // close on navigation
  useEffect(() => setOpen(false), [path]);

  // ⌘K / Ctrl+K opens, Esc closes
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen(true);
      }
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <>
      {home ? (
        <header className="sticky top-0 z-30">
          <div className="mx-auto grid h-[84px] max-w-[1200px] grid-cols-[1fr_auto_1fr] items-center px-4 sm:px-6">
            <Link href="/" className="flex w-fit items-center transition hover:-rotate-6" aria-label="larps.ink home">
              <LarpsMark size={54} color={dark ? "#fff" : undefined} />
            </Link>
            <nav className="hidden h-[52px] items-center rounded-full bg-[#fff] px-2 font-sans text-[16px] font-semibold md:flex">
              {[["/#trending", "Trending"], ["/#checks", "What we check"], ["/#score", "The score"]].map(([href, label]) => (
                <Link key={href} href={href} className="rounded-full px-5 py-2 transition hover:bg-[#e6f0ff]">
                  {label}
                </Link>
              ))}
            </nav>
            <span className="md:hidden" />
            <button
              onClick={() => setOpen(true)}
              aria-label="Search tokens and dev wallets"
              title="Search  ⌘K"
              className={`ml-auto flex h-[52px] items-center gap-2.5 rounded-full px-6 font-sans text-[16px] font-semibold transition hover:bg-[#1d63ed] hover:text-[#fff] active:scale-[0.98] ${dark ? "bg-[#c4dcff] text-[#0c0f14]" : "bg-[#0c0f14] text-[#fff]"}`}
            >
              <Search size={18} strokeWidth={2.4} /> Search
            </button>
          </div>
        </header>
      ) : (
        <header className="relative z-30">
          <div className="mx-auto flex h-[76px] max-w-[1120px] items-center gap-4 px-4 sm:px-6">
            <Link href="/" className="flex shrink-0 items-center" aria-label="larps.ink home">
              <LarpsMark size={54} />
            </Link>
            <button
              onClick={() => setOpen(true)}
              aria-label="Search tokens and dev wallets"
              title="Search  ⌘K"
              className="pill ml-auto h-11 px-5 font-sans text-[15px]"
            >
              <Search size={16} /> Search
            </button>
          </div>
        </header>
      )}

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
