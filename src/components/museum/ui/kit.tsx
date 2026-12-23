import { ArrowUpRight } from "lucide-react";
import type { ReactNode } from "react";

/** A visible ring for whoever moves with the keyboard. */
export const FOCUS = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-600";

export const EYEBROW = "font-mono text-[11px] uppercase tracking-[0.14em] text-neutral-500";

/** The least height of what you can press, with a mouse and with a finger. */
export const PRESS = "min-h-10 [@media(pointer:coarse)]:min-h-11";
/** The size of a round button, with a mouse and with a finger. */
export const PRESS_ROUND = "size-10 [@media(pointer:coarse)]:size-11";

const PILL = `inline-flex ${PRESS} items-center justify-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium transition ${FOCUS}`;
export const MAIN_BUTTON = `${PILL} bg-neutral-900 text-white shadow-sm hover:bg-neutral-700`;
export const BUTTON = `${PILL} bg-white text-neutral-900 ring-1 ring-black/10 hover:bg-neutral-50`;

/** For what only helps with a keyboard and mouse: gone on touch screens. */
export const NO_TOUCH = "[@media(pointer:coarse)]:hidden";
/** For what only helps on touch screens. */
export const TOUCH_ONLY = "hidden [@media(pointer:coarse)]:inline";

const KEY_LOOKS = {
  raised: "h-6 min-w-6 border-b-2 border-neutral-300 bg-white px-1.5 font-semibold text-neutral-800 ring-1 ring-black/10",
  light: "size-6 bg-black/5 text-neutral-700",
  dark: "size-6 bg-white/15 text-white",
};

interface KeyCapProps {
  children: ReactNode;
  /** Raised on its own, or flat on a light or a dark button. */
  look?: keyof typeof KEY_LOOKS;
  /** For a button that names its key in `aria-keyshortcuts`. */
  "aria-hidden"?: true;
}

/** A small drawing of a key. It hides on touch screens. */
export function KeyCap({ children, look = "raised", "aria-hidden": hidden }: KeyCapProps) {
  return (
    <kbd aria-hidden={hidden} className={`inline-grid shrink-0 place-items-center rounded-md font-mono text-xs ${KEY_LOOKS[look]} ${NO_TOUCH}`}>
      {children}
    </kbd>
  );
}

/** A pill that opens another site in a new tab. */
export function OutLink({ href, main = false, children }: { href: string; main?: boolean; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={main ? MAIN_BUTTON : BUTTON}>
      {children}
      <ArrowUpRight className="size-3.5" aria-hidden />
    </a>
  );
}

/** A titled block in a panel. */
export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-8">
      <h3 className="text-lg font-bold tracking-tight">{title}</h3>
      {children}
    </section>
  );
}

/** Previous and next at the foot of a panel. A side without somewhere to go stays empty. */
export function PrevNext({ previous, next }: { previous?: Neighbour; next?: Neighbour }) {
  return (
    <nav aria-label="Previous and next" className="mt-8 grid grid-cols-2 gap-2 border-t border-black/5 pt-5">
      {previous ? <Step {...previous} label="Previous" /> : <span />}
      {next && <Step {...next} label="Next" className="text-right" />}
    </nav>
  );
}

interface Neighbour {
  name: string;
  onPick: () => void;
}

/** One side of the previous and next row. */
function Step({ name, onPick, label, className = "" }: Neighbour & { label: string; className?: string }) {
  return (
    <button
      type="button"
      onClick={onPick}
      className={`min-w-0 rounded-2xl bg-white px-4 py-3 text-left ring-1 ring-black/5 transition hover:bg-neutral-50 ${FOCUS} ${className}`}
    >
      <span className="block text-[13px] text-neutral-500">{label}</span>
      <span className="block break-words text-sm font-medium leading-snug">{name}</span>
    </button>
  );
}
