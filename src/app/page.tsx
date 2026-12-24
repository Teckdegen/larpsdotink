import { Big, Pulse } from "@/components/Big";
import { Channels } from "@/components/Channels";
import { HeroInk } from "@/components/HeroInk";
import { Polygraph } from "@/components/Polygraph";
import { GlassSearch } from "@/components/SearchBar";
import { Trending } from "@/components/Trending";
import { VerdictDial } from "@/components/VerdictDial";

export default function Home() {
  return (
    <>
      <section className="mx-auto max-w-[1200px] px-3 sm:px-6">
        <div className="relative isolate flex min-h-[min(680px,calc(100svh-108px))] flex-col items-center justify-center overflow-hidden rounded-[28px] bg-[#1d63ed] px-4 py-16 text-center text-[#fff] sm:rounded-[36px] sm:px-10">
          <HeroInk />
          <div className="rise relative w-full">
            <p className="text-[18px] font-semibold sm:text-[23px]">The lie detector for tokens on Ink</p>
            <h1 className="mt-4 text-[clamp(60px,11.5vw,136px)] font-semibold leading-[0.98] tracking-[-0.055em]">Is it a larp?</h1>
            <div className="mx-auto mt-9 w-full max-w-[580px]">
              <GlassSearch dark />
            </div>
          </div>
        </div>
      </section>

      <Trending />

      <section className="pt-28 sm:pt-44">
        <Big>
          Devs say <Pulse /> a lot of things
        </Big>
        <div className="mx-auto mt-12 max-w-[1200px] px-3 sm:mt-20 sm:px-6">
          <div className="overflow-hidden rounded-[28px] bg-[#fff] py-3">
            <Polygraph />
          </div>
        </div>
      </section>

      <section id="checks" data-dark className="mt-28 bg-[#0c0f14] py-28 text-[#fff] sm:mt-44 sm:py-40">
        <Big>
          We check <Pulse color="#5b9bff" /> what they don&apos;t say
        </Big>
        <div className="mt-12 sm:mt-20">
          <Channels />
        </div>
      </section>

      <section id="score" className="py-28 sm:py-40">
        <Big>
          Then you get <Pulse /> one score
        </Big>
        <div className="mt-12 px-3 sm:mt-20 sm:px-6">
          <VerdictDial />
        </div>
      </section>

      <footer data-dark className="bg-[#0c0f14] px-4 py-10 text-center text-[#fff] sm:py-12">
        <p className="whitespace-nowrap text-[clamp(30px,8vw,48px)] font-semibold leading-none tracking-[-0.04em]">Ink does not lie.</p>
      </footer>
    </>
  );
}
