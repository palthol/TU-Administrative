import type { Transition } from "motion/react";

/** Atlas motion tokens from the billing spec, mapped 1:1 onto motion/react. */
export const easeExpo = [0.16, 1, 0.3, 1] as const;

export const fade: Transition = { duration: 0.25, ease: easeExpo };
export const slide: Transition = { duration: 0.42, ease: easeExpo };
export const paneIn: Transition = { duration: 0.35, ease: easeExpo };
export const paneOut: Transition = { duration: 0.14, ease: easeExpo };
export const digitOut: Transition = { duration: 0.16, ease: easeExpo };
export const keyFlash: Transition = { duration: 0.32, ease: easeExpo };
export const shake: Transition = { duration: 0.42, ease: "easeOut" };
export const listExit: Transition = { duration: 0.16, ease: easeExpo };

export const digitSpring: Transition = {
  type: "spring",
  stiffness: 560,
  damping: 24,
  mass: 0.7,
};
export const sizeSpring: Transition = {
  type: "spring",
  stiffness: 260,
  damping: 28,
};
export const rowSpring: Transition = {
  type: "spring",
  stiffness: 420,
  damping: 36,
};
export const barSpring: Transition = {
  type: "spring",
  stiffness: 500,
  damping: 40,
};
export const riseSpring: Transition = {
  type: "spring",
  stiffness: 300,
  damping: 30,
};

export const reducedTransition: Transition = { duration: 0 };

export const SHAKE_X = [0, -14, 11, -7, 4, 0] as const;
export const SELECT_HOLD_MS = 220;
export const LONG_PRESS_MS = 450;

export function motionOrReduced(
  reduced: boolean | null,
  transition: Transition,
): Transition {
  return reduced ? reducedTransition : transition;
}
