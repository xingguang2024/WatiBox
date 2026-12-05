// One motion vocabulary for the panel. Durations in milliseconds; the easing
// is CSS's `cubic-bezier` — a fast start that settles, no bounce.

import { signal } from "nsh";

export const MOTION = {
  /** A colour or opacity flip under the pointer. */
  fast: 110,
  /** Anything that moves. */
  base: 170,
  /** A whole panel or sheet arriving. */
  slow: 240,
  ease: "cubic-bezier(0.2, 0.8, 0.2, 1)",
} as const;

/**
 * False on the first frame, true one after it. A transition needs two frames
 * to run, so a thing that mounts mid-state snaps without this.
 */
export function appears(delay = 16) {
  const shown = signal(false);
  setTimeout(() => shown.set(true), delay);
  return shown;
}

/** Fade in, optionally sliding up from `dy` points. */
export function enter(shown: boolean, dy = 0) {
  return {
    opacity: shown ? 1 : 0,
    transform: dy === 0 ? undefined : `translateY(${shown ? 0 : dy}px)`,
    transitionProperty: "opacity, transform",
    transitionDuration: MOTION.slow,
    transitionTimingFunction: MOTION.ease,
  };
}

/** A background that eases under the pointer. */
export const tint = {
  transitionProperty: "background-color, opacity, transform",
  transitionDuration: MOTION.fast,
  transitionTimingFunction: MOTION.ease,
};
