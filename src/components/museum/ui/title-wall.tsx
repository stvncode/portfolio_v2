import { ArrowLeft } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { EXHIBITS, findExhibit, MUSEUM_TITLE, type Release, type Wing, WINGS } from "@/data/museum";
import { PEOPLE } from "@/lib/museum/contributor-facts";

/** The print each season shows, and its wing's wall paint in the shade and under the lamp. */
const WALLS: Record<Release, { exhibit: string; shade: string; lit: string }> = {
  "2.8": { exhibit: "party-mode-dashboard", shade: "#445240", lit: "#8d9e83" },
  "2.9": { exhibit: "discover-page", shade: "#5e4726", lit: "#b89a6b" },
  "2.10": { exhibit: "milkdrop-visualizer", shade: "#5c2715", lit: "#b4623f" },
  "2.11": { exhibit: "statistics", shade: "#141d35", lit: "#40558a" },
};

/** Seconds from one season to the next, and until one is all there: a quarter and 4% of a round of `animate-season`. */
const TURN = 5;
const FADE = 0.8;

/** The exhibition's title wall, to look at while the museum loads: a print of each season in turn, on its wing's paint. */
export function TitleWall() {
  const [title, collection] = MUSEUM_TITLE.split(": ");
  return (
    <div className="absolute inset-0 overflow-y-auto overflow-x-hidden">
      {WINGS.map(({ release }, index) => (
        <InTurn key={release} index={index} className="fixed inset-0" style={{ background: WALLS[release].shade }} />
      ))}
      <div className="relative mx-auto grid min-h-full max-w-6xl content-center gap-6 px-6 pb-8 pt-14 md:grid-cols-[2fr_3fr] md:items-center md:gap-12 lg:gap-20 lg:px-10 2xl:max-w-[88rem]">
        <Link
          href="/"
          className="absolute left-6 top-5 inline-flex items-center gap-2 rounded-sm text-sm text-white/85 transition hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white lg:left-10"
        >
          <ArrowLeft className="size-4" aria-hidden />
          steventravers.fr
        </Link>
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-white/85">Now showing: 2026</p>
          <p className="mt-3 text-balance text-4xl/[1.05] font-bold tracking-tight lg:text-6xl/[1.05]">{title}</p>
          <p className="mt-3 text-lg text-white/90 lg:text-xl">{collection}</p>
          <p className="mt-4 max-w-sm text-[15px] leading-relaxed text-white/85 [@media(max-height:700px)]:hidden">
            {EXHIBITS.length} pieces in four wings, and a room for the {PEOPLE} people behind them.
          </p>
          <ul className="-mx-3 mt-8 hidden max-w-sm text-sm md:[@media(min-height:640px)]:block">
            {WINGS.map((wing, index) => (
              <li key={wing.release} className="relative">
                <InTurn index={index} className="absolute inset-0 rounded-lg bg-white/15" />
                <p className="relative flex gap-3 px-3 py-2">
                  <span className="w-16 font-semibold">{wing.season.split(" ")[0]}</span>
                  <span className="flex-1 text-white/85">{wing.name.split(": ")[1]}</span>
                  <span className="font-mono text-xs leading-5 text-white/85">{wing.release}</span>
                </p>
              </li>
            ))}
          </ul>
        </div>
        <div className="grid">
          {WINGS.map((wing, index) => (
            <InTurn key={wing.release} index={index} className="relative [grid-area:1/1]">
              <Print wing={wing} first={index === 0} />
            </InTurn>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Shows its children while it is their season's turn. Without motion the first season stays up. */
function InTurn({ index, className, style, children }: { index: number; className: string; style?: CSSProperties; children?: ReactNode }) {
  return (
    <div
      className={`animate-season motion-reduce:animate-none ${index > 0 ? "opacity-0" : ""} ${className}`}
      style={{ ...style, animationDelay: `${index * TURN - FADE}s` }}
    >
      {children}
    </div>
  );
}

/**
 * One season's print as it hangs in the museum: a gilt frame under a brass lamp, with its label below. Beside the title
 * it is as wide as leaves room for all of that on the screen.
 */
function Print({ wing, first }: { wing: Wing; first: boolean }) {
  const { exhibit: id, lit } = WALLS[wing.release];
  const { title, plaque, artwork } = findExhibit(id)!;
  return (
    <figure className="mx-auto md:max-w-[calc((100dvh-20.5rem)*1.5)] [@media(max-height:500px)]:max-w-[calc((100dvh-12.5rem)*1.5)]">
      <div aria-hidden className="absolute -inset-x-[18%] -bottom-8 -top-[22%]" style={{ background: `radial-gradient(closest-side, ${lit} 25%, transparent)` }} />
      <div aria-hidden className="relative mx-auto h-2 w-1/4 rounded-full bg-gradient-to-b from-[#ecca80] to-[#8f6826] shadow-[0_6px_10px_rgba(0,0,0,0.35)]" />
      <div aria-hidden className="relative mx-auto mb-2 h-3 w-1.5 bg-[#8f6826]" />
      <div className="relative bg-[linear-gradient(145deg,#e3bd6b,#9b6f2b_45%,#7d5820_60%,#c99d4c)] p-2 shadow-[0_24px_40px_-12px_rgba(0,0,0,0.55)] sm:p-2.5">
        <div className="bg-[#f6f3ec] p-[4%] shadow-[inset_0_2px_8px_rgba(0,0,0,0.3)]">
          <Image
            src={artwork!.parts[0].srcSmall}
            alt=""
            width={1024}
            height={640}
            unoptimized
            priority={first}
            className="aspect-[16/10] w-full object-cover object-top"
          />
        </div>
      </div>
      <figcaption className="relative mt-5 bg-[#ece7dc] px-4 py-3 text-[13px] leading-snug text-[#26231f] shadow-[0_4px_10px_rgba(0,0,0,0.3)] sm:min-h-[6.75rem] sm:w-80 max-md:[@media(max-height:700px)]:hidden [@media(max-height:500px)]:hidden">
        <span className="block text-[15px] font-semibold">{title}</span>
        <span className="block text-[11px] text-[#6b655c]">
          Music Assistant {wing.release} · {wing.season}
        </span>
        <span className="mt-1.5 hidden sm:block">{plaque}</span>
      </figcaption>
    </figure>
  );
}
