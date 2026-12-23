"use client";

import { type MutableRefObject, useEffect, useRef } from "react";

export interface MuseumKeyActions {
  /** E, or Enter when no button has the focus. */
  onUse: () => void;
  onEscape: () => void;
  /** A walking key went down, other than the left and right arrows: panels step with those. */
  onWalk: () => void;
}

const WALK_KEYS = ["w", "a", "s", "d", "z", "q", "arrowup", "arrowdown"];

/** Tracks the held keys for walking and routes the others. Typing in a field stays in the field. */
export function useMuseumKeys(keys: MutableRefObject<Set<string>>, actions: MuseumKeyActions) {
  const latest = useRef(actions);
  latest.current = actions;

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const key = event.key.toLowerCase();
      if (key === "escape") return latest.current.onEscape();
      if (event.target instanceof HTMLInputElement) return;
      if (key.startsWith("arrow")) event.preventDefault();
      keys.current.add(key);
      if (event.repeat) return;
      const onButton = event.target instanceof HTMLElement && event.target.closest("button, a") !== null;
      if (key === "e" || (key === "enter" && !onButton)) latest.current.onUse();
      else if (WALK_KEYS.includes(key)) latest.current.onWalk();
    }
    function handleKeyUp(event: KeyboardEvent) {
      keys.current.delete(event.key.toLowerCase());
    }
    function handleBlur() {
      keys.current.clear();
    }
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    window.addEventListener("blur", handleBlur);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
      window.removeEventListener("blur", handleBlur);
    };
  }, [keys]);
}
