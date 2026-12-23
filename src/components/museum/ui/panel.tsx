import type { ReactNode } from "react";

/** From this width up the panel stands at the right; below it is a sheet at the bottom. */
const WIDE_FROM = 768;
const WIDTH = 420;
const MARGIN = 16;
/** The sheet's share of the screen's height. */
const SHEET = 0.5;

interface PanelProps {
  /** Names the panel for screen readers. */
  label: string;
  onClose: () => void;
  children: ReactNode;
}

/** The card beside what you are looking at: at the right of wide screens, a sheet at the bottom of phones. */
export function Panel({ label, onClose, children }: PanelProps) {
  return (
    <section
      aria-label={label}
      className="absolute inset-x-0 bottom-0 z-30 h-1/2 overflow-y-auto rounded-t-3xl bg-[#fbf8f2] p-6 text-neutral-800 shadow-2xl md:inset-y-4 md:left-auto md:right-4 md:h-auto md:w-[420px] md:rounded-3xl"
    >
      <button type="button" onClick={onClose}>
        Close
      </button>
      {children}
    </section>
  );
}

/** The shares of a `width` by `height` screen the panel covers, for the camera to keep what it looks at beside it. */
export function panelCover(width: number, height: number): { right: number; bottom: number } {
  return width >= WIDE_FROM && height > 0 ? { right: (WIDTH + MARGIN) / width, bottom: 0 } : { right: 0, bottom: SHEET };
}
