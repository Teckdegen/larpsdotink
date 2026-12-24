import type { ReactNode } from "react";

const tag = "absolute whitespace-nowrap rounded-full px-5 py-2.5 text-[17px] font-bold";

function Card({ bg, fg, title, children }: { bg: string; fg: string; title: string; children: ReactNode }) {
  return (
    <div className="relative h-[430px] w-[290px] shrink-0 snap-start overflow-hidden rounded-[28px] p-7 sm:w-auto" style={{ background: bg, color: fg }}>
      <h3 className="relative z-10 text-[25px] font-semibold leading-[1.18] tracking-[-0.03em]">{title}</h3>
      <div aria-hidden>{children}</div>
    </div>
  );
}

/** The four things a scan reads, one picture each. */
export function Channels() {
  return (
    <div className="no-scrollbar mx-auto flex max-w-[1200px] snap-x scroll-pl-4 gap-4 sm:scroll-pl-0 overflow-x-auto px-4 sm:grid sm:grid-cols-2 sm:px-6 lg:grid-cols-4">
      <Card bg="#1d63ed" fg="#fff" title="Has this dev rugged before?">
        <span className={`${tag} left-[-14px] top-[168px] -rotate-6 bg-[#ff6b57] text-[#0c0f14]`}>rugged</span>
        <span className={`${tag} left-[112px] top-[196px] rotate-3 bg-[#0c0f14] text-[#fff]`}>dead in 2 days</span>
        <span className={`${tag} left-[26px] top-[252px] rotate-6 bg-[#ff6b57] text-[#0c0f14]`}>rugged</span>
        <span className={`${tag} left-[150px] top-[286px] -rotate-6 bg-[#5fd39a] text-[#0c0f14]`}>alive</span>
        <span className={`${tag} left-[-20px] top-[326px] rotate-2 bg-[#0c0f14] text-[#fff]`}>new wallet</span>
        <span className={`${tag} left-[134px] top-[366px] rotate-3 bg-[#ff6b57] text-[#0c0f14]`}>rugged again</span>
      </Card>
      <Card bg="#fff" fg="#0c0f14" title="Are the top holders one person?">
        <svg viewBox="0 0 280 290" className="absolute inset-x-0 bottom-0 w-full">
          <path d="M140 138L58 84M140 138L226 76M140 138L54 214M140 138L222 218M140 138L142 268" stroke="#0c0f14" strokeWidth="5" />
          <circle cx="140" cy="138" r="50" fill="#0c0f14" />
          <circle cx="58" cy="84" r="27" fill="#1d63ed" />
          <circle cx="226" cy="76" r="34" fill="#1d63ed" />
          <circle cx="54" cy="214" r="36" fill="#1d63ed" />
          <circle cx="222" cy="218" r="26" fill="#1d63ed" />
          <circle cx="142" cy="268" r="20" fill="#1d63ed" />
          <text x="140" y="146" textAnchor="middle" fontSize="23" fontWeight="800" fill="#fff">same</text>
        </svg>
      </Card>
      <Card bg="#ffd84d" fg="#0c0f14" title="Who already cashed out?">
        <svg viewBox="0 0 280 270" className="absolute inset-x-0 bottom-0 w-full">
          <path d="M0 214L62 176L104 192L166 76L206 128L280 262V270H0Z" fill="#0c0f14" />
          <circle cx="166" cy="76" r="15" fill="#ff6b57" />
          <circle cx="206" cy="128" r="15" fill="#ff6b57" />
          <circle cx="62" cy="176" r="15" fill="#5fd39a" />
        </svg>
        <span className={`${tag} right-4 top-[152px] rotate-3 bg-[#fff]`}>dev sold</span>
        <span className={`${tag} left-4 top-[262px] -rotate-6 bg-[#fff]`}>dev bought</span>
      </Card>
      <Card bg="#ff8f7d" fg="#0c0f14" title="Is there real code behind it?">
        <div className="absolute inset-x-6 bottom-[-20px] h-[262px] rounded-[22px] bg-[#0c0f14] p-6">
          <div className="flex gap-2">
            {["#ff6b57", "#ffd84d", "#5fd39a"].map((c) => (
              <i key={c} className="h-3 w-3 rounded-full" style={{ background: c }} />
            ))}
          </div>
          {[["62%", "#fff"], ["84%", "#5b9bff"], ["44%", "#fff"], ["70%", "#5b9bff"], ["30%", "#fff"]].map(([w, c], i) => (
            <div key={i} className="mt-[18px] h-3 rounded-full" style={{ width: w, background: c, opacity: 0.9 }} />
          ))}
        </div>
        <span className={`${tag} right-3 top-[232px] rotate-6 bg-[#5fd39a]`}>it&apos;s real</span>
      </Card>
    </div>
  );
}
