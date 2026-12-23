import type { KeyboardEvent as ReactKeyboardEvent } from "react";

/** Which of the keys 1 to 9 went down, going by its place: on a French keyboard the 1 types "&". */
export function digitOf(event: KeyboardEvent): number | null {
  const digit = /^(?:Digit|Numpad)([1-9])$/.exec(event.code)?.[1];
  return digit ? Number(digit) : null;
}

/** For something that scrolls: keeps the up and down arrows, which the page would walk with. */
export function keepScrollKeys(event: ReactKeyboardEvent) {
  if (event.key === "ArrowUp" || event.key === "ArrowDown") event.stopPropagation();
}
