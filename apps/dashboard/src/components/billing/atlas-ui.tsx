import type { ReactNode } from "react";
import { motion, useReducedMotion } from "motion/react";
import { cn } from "../../lib/utils.ts";
import { motionOrReduced, riseSpring, slide } from "./motion.ts";

export function AtlasAvatar({
  initials,
  size = 40,
}: {
  initials: string;
  size?: 28 | 32 | 40;
}) {
  const px = size === 28 ? "h-7 w-7 text-[9px]" : size === 32 ? "h-8 w-8 text-[10px]" : "h-10 w-10 text-[11px]";
  return (
    <span
      aria-hidden="true"
      className={`grid shrink-0 place-items-center border border-hair-strong font-atlas-mono tracking-[0.06em] text-bone ${px}`}
    >
      {initials}
    </span>
  );
}

export function HairRule({
  crosshairs = false,
  className = "",
}: {
  crosshairs?: boolean | "columns" | "ends";
  className?: string;
}) {
  const mark =
    crosshairs === true || crosshairs === "ends"
      ? "atlas-rule-ends"
      : crosshairs === "columns"
        ? "atlas-rule-x"
        : "";
  return (
    <div
      className={cn("atlas-rule relative h-px bg-hair", mark, className)}
      aria-hidden="true"
    />
  );
}

export function AtlasCheckMark() {
  const reduced = useReducedMotion();
  return (
    <svg
      viewBox="0 0 18 18"
      width="18"
      height="18"
      className="mr-2 shrink-0 stroke-bone fill-none"
      aria-hidden="true"
    >
      <motion.rect
        x="0.5"
        y="0.5"
        width="17"
        height="17"
        initial={reduced ? false : { pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={reduced ? { duration: 0 } : { duration: 0.45, delay: 0 }}
      />
      <motion.path
        d="M4.6 9.2 L7.6 12.2 L13.4 5.6"
        initial={reduced ? false : { pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={reduced ? { duration: 0 } : { duration: 0.38, delay: 0.28 }}
      />
    </svg>
  );
}

export function AtlasDiamondMark() {
  const reduced = useReducedMotion();
  return (
    <svg
      viewBox="0 0 18 18"
      width="18"
      height="18"
      className="mr-2 shrink-0 stroke-bone fill-none"
      aria-hidden="true"
    >
      <motion.path
        d="M9 1.6 L16.4 9 L9 16.4 L1.6 9 Z"
        initial={reduced ? false : { pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={reduced ? { duration: 0 } : { duration: 0.45 }}
      />
    </svg>
  );
}

export function ProgressLine({ progress }: { progress: number }) {
  const reduced = useReducedMotion();
  const value = Math.max(0, Math.min(1, progress));
  return (
    <div className="relative mx-5 h-px bg-hair" aria-hidden="true">
      <motion.span
        className="absolute inset-y-0 left-0 origin-left bg-gold"
        initial={false}
        animate={{ scaleX: value }}
        transition={motionOrReduced(reduced, slide)}
        style={{ width: "100%" }}
      />
    </div>
  );
}

export function AtlasTopBar({
  left,
  index,
  onLeft,
}: {
  left: "close" | "back" | "none";
  index: string;
  onLeft?: () => void;
}) {
  return (
    <header className="flex h-14 shrink-0 items-center justify-between px-5">
      {left === "none" ? (
        <span className="w-8" />
      ) : (
        <button
          type="button"
          className="grid h-11 w-11 place-items-center font-atlas text-lg leading-none text-bone"
          aria-label={left === "close" ? "Close" : "Back"}
          onClick={onLeft}
        >
          {left === "close" ? "×" : "←"}
        </button>
      )}
      <span className="font-atlas-mono text-[11px] tracking-[0.18em] text-stone">
        {index}
      </span>
    </header>
  );
}

export function DockedButton({
  children,
  onClick,
  disabled = false,
  busy = false,
}: {
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  busy?: boolean;
}) {
  const reduced = useReducedMotion();
  return (
    <motion.div
      className="px-5 pb-6 pt-3"
      initial={reduced ? false : { y: 24, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      exit={reduced ? { opacity: 0 } : { y: 16, opacity: 0 }}
      transition={motionOrReduced(reduced, riseSpring)}
    >
      <motion.button
        type="button"
        className="atlas-action w-full border border-bone text-bone"
        disabled={disabled || busy}
        whileTap={reduced ? undefined : { scale: 0.98 }}
        onClick={onClick}
      >
        {busy ? "Working…" : children}
      </motion.button>
    </motion.div>
  );
}

export function StepFrame({
  dir,
  reduced,
  children,
}: {
  dir: number;
  reduced: boolean | null;
  children: ReactNode;
}) {
  return (
    <motion.div
      className="flex min-h-0 flex-1 flex-col"
      custom={dir}
      variants={{
        enter: (direction: number) =>
          reduced
            ? { opacity: 0 }
            : {
                x: direction >= 0 ? 64 : -64,
                opacity: 0,
                filter: "blur(4px)",
              },
        center: { x: 0, opacity: 1, filter: "blur(0px)" },
        exit: (direction: number) =>
          reduced
            ? { opacity: 0 }
            : {
                x: direction >= 0 ? -48 : 48,
                opacity: 0,
                filter: "blur(4px)",
              },
      }}
      initial="enter"
      animate="center"
      exit="exit"
      transition={motionOrReduced(reduced, slide)}
    >
      {children}
    </motion.div>
  );
}
