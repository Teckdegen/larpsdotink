"use client";
import { Channels } from "@/components/Channels";
import { Polygraph } from "@/components/Polygraph";
import { GlassSearch } from "@/components/SearchBar";
import { Trending } from "@/components/Trending";
import { VerdictDial } from "@/components/VerdictDial";

export default function Home() {
  const again = () => {
    window.scrollTo({ top: 0, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    document.querySelector<HTMLTextAreaElement>("#check textarea")?.focus({ preventScroll: true });
  };
  return (
    <>
      <section className="flex min-h-[calc(100svh-76px)] flex-col overflow-hidden">
        <div className="rise mx-auto flex w-full max-w-[1040px] flex-1 flex-col justify-center px-4 pb-10 pt-4 text-center sm:px-6">
          <h1 className="text-[clamp(58px,11vw,124px)] font-extrabold leading-[0.9] tracking-[-0.06em]">Is it a larp?</h1>
          <p className="mt-5 font-sans text-[18px] font-semibold sm:mt-6 sm:text-[22px]">The lie detector for tokens on Ink.</p>
          {/* above the paper, so ticker results open over it */}
          <div id="check" className="relative z-10 mx-auto mt-7 w-full max-w-[580px] sm:mt-7">
            <GlassSearch />
          </div>
        </div>
        <div className="strip">
          <Polygraph />
        </div>
        <div className="h-6 sm:h-10" />
      </section>

      <Trending />

      <section className="pt-16 sm:pt-24">
        <h2 className="mx-auto max-w-[1040px] px-4 pb-10 text-[44px] font-extrabold leading-[0.95] tracking-[-0.055em] sm:px-6 sm:pb-14 sm:text-[60px]">
          Hooked up to
          <br />
          four needles.
        </h2>
        <Channels />
      </section>

      <VerdictDial />

      <section className="bg-[#0c0f14] px-4 py-24 text-center text-[#fff] sm:py-32">
        <h2 className="text-[clamp(46px,8vw,92px)] font-extrabold leading-[0.92] tracking-[-0.06em]">
          Ink does
          <br />
          not lie.
        </h2>
        <button onClick={again} className="mt-10 h-14 rounded-full bg-[#c4dcff] px-8 text-[18px] font-bold text-[#0c0f14] transition hover:bg-[#fff] active:scale-[0.98]">
          Check a token
        </button>
      </section>
    </>
  );
}
