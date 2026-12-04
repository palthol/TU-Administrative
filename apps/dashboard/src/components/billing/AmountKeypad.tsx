import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  AnimatePresence,
  motion,
  useAnimationControls,
  useReducedMotion,
} from "motion/react";
import {
  AMOUNT_KEYS,
  amountFontSize,
  amountGlyphs,
  applyAmountKey,
  applyAmountSubmit,
  eventToAmountKey,
  isTypingTarget,
  isZeroAmount,
  parseAmountCents,
  type AmountKey,
} from "./amount-input.ts";
import { AtlasCheckMark, AtlasDiamondMark } from "./atlas-ui.tsx";
import {
  digitOut,
  digitSpring,
  keyFlash,
  LONG_PRESS_MS,
  motionOrReduced,
  SHAKE_X,
  shake as shakeTransition,
  sizeSpring,
} from "./motion.ts";

export type AmountChange = {
  raw: string;
  cents: number;
};

export type AmountDisplayProps = {
  raw: string;
  variant?: "amount" | "who" | "result";
  kicker?: string | null;
  kickerMark?: "check" | "diamond" | null;
  shakeToken?: number;
};

export type AmountKeypadProps = {
  value?: string;
  defaultValue?: string;
  onChange?: (next: AmountChange) => void;
  onOwed?: (cents: number) => void;
  onRecord?: (cents: number) => void;
  captureKeyboard?: boolean;
};

function BackspaceGlyph() {
  return (
    <svg
      viewBox="0 0 24 16"
      width="28"
      height="18"
      aria-hidden="true"
      className="stroke-bone fill-none"
    >
      <path d="M7.5 1.5H22.5V14.5H7.5L1.5 8Z" strokeWidth="1.2" />
      <path d="M10.5 5.5L16.5 10.5M16.5 5.5L10.5 10.5" strokeWidth="1.2" />
    </svg>
  );
}

export function AmountDisplay({
  raw,
  variant = "amount",
  kicker = null,
  kickerMark = null,
  shakeToken = 0,
}: AmountDisplayProps) {
  const reduced = useReducedMotion();
  const glyphs = amountGlyphs(raw);
  const fontSize = amountFontSize(raw, variant);
  const empty = glyphs.length === 0;
  const shakeControls = useAnimationControls();

  useEffect(() => {
    if (shakeToken === 0 || reduced) return;
    void shakeControls
      .start({ x: [...SHAKE_X], transition: shakeTransition })
      .then(() => shakeControls.set({ x: 0 }));
  }, [reduced, shakeControls, shakeToken]);

  return (
    <motion.div
      className="relative min-w-0"
      animate={shakeControls}
      aria-live="polite"
      aria-atomic="true"
      aria-label={
        empty ? "Amount $0" : `Amount $${glyphs.map((glyph) => glyph.char).join("")}`
      }
    >
      <div className="relative mb-1 min-h-[1.1rem]">
        <AnimatePresence mode="wait" initial={false}>
          {kicker ? (
            <motion.p
              key={kicker}
              className="absolute inset-x-0 top-0 flex items-center font-atlas-mono text-[11px] uppercase tracking-[0.16em] text-stone"
              initial={reduced ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={motionOrReduced(reduced, { duration: 0.25, ease: [0.16, 1, 0.3, 1] })}
            >
              {kickerMark === "check" ? <AtlasCheckMark /> : null}
              {kickerMark === "diamond" ? <AtlasDiamondMark /> : null}
              {kicker}
            </motion.p>
          ) : null}
        </AnimatePresence>
      </div>
      <motion.div
        className="flex items-baseline font-display font-medium tabular-nums leading-[.9] text-bone"
        animate={{ fontSize }}
        transition={motionOrReduced(reduced, sizeSpring)}
      >
        <span
          className="mr-[0.08em] text-stone"
          style={{ fontSize: "0.55em" }}
          aria-hidden="true"
        >
          $
        </span>
        <span className="inline-flex items-baseline overflow-visible">
          {empty ? (
            <span className="text-bone/35">0</span>
          ) : (
            <AnimatePresence mode="popLayout" initial={false}>
              {glyphs.map((glyph) => (
                <motion.span
                  key={glyph.key}
                  layout="position"
                  className="inline-block"
                  initial={
                    reduced
                      ? false
                      : {
                          y: "0.45em",
                          scale: 0.55,
                          opacity: 0,
                          filter: "blur(4px)",
                        }
                  }
                  animate={{
                    y: 0,
                    scale: 1,
                    opacity: 1,
                    filter: reduced ? "blur(0px)" : "blur(0px)",
                  }}
                  exit={
                    reduced
                      ? { opacity: 0 }
                      : {
                          y: "0.35em",
                          scale: 0.7,
                          opacity: 0,
                          transition: digitOut,
                        }
                  }
                  transition={motionOrReduced(reduced, digitSpring)}
                >
                  {glyph.char}
                </motion.span>
              ))}
            </AnimatePresence>
          )}
        </span>
      </motion.div>
    </motion.div>
  );
}

function KeyCap({
  label,
  ariaLabel,
  onPress,
  onLongPress,
}: {
  label: string | ReactNode;
  ariaLabel: string;
  onPress: () => void;
  onLongPress?: () => void;
}) {
  const reduced = useReducedMotion();
  const [flash, setFlash] = useState(0);
  const longTimer = useRef<number | null>(null);
  const didLong = useRef(false);

  function clearTimer() {
    if (longTimer.current != null) {
      window.clearTimeout(longTimer.current);
      longTimer.current = null;
    }
  }

  return (
    <motion.button
      type="button"
      aria-label={ariaLabel}
      className="amount-key relative grid place-items-center text-bone"
      whileTap={reduced ? undefined : { scale: 0.86 }}
      transition={motionOrReduced(reduced, digitSpring)}
      onPointerDown={() => {
        didLong.current = false;
        setFlash((n) => n + 1);
        if (!onLongPress) return;
        clearTimer();
        longTimer.current = window.setTimeout(() => {
          didLong.current = true;
          onLongPress();
        }, LONG_PRESS_MS);
      }}
      onPointerUp={clearTimer}
      onPointerLeave={clearTimer}
      onPointerCancel={clearTimer}
      onClick={() => {
        if (didLong.current) return;
        onPress();
      }}
    >
      {label}
      <AnimatePresence>
        {flash > 0 && !reduced ? (
          <motion.span
            key={flash}
            aria-hidden="true"
            className="pointer-events-none absolute inset-2 border border-hair-strong"
            initial={{ opacity: 1, scale: 0.9 }}
            animate={{ opacity: 0, scale: 1.06 }}
            exit={{ opacity: 0 }}
            transition={keyFlash}
          />
        ) : null}
      </AnimatePresence>
    </motion.button>
  );
}

export function AmountKeypadPad({
  onKey,
}: {
  onKey: (key: AmountKey) => void;
}) {
  return (
    <div className="grid grid-cols-3 px-4 pb-3">
      {AMOUNT_KEYS.map((key) => (
        <KeyCap
          key={key}
          ariaLabel={
            key === "backspace"
              ? "Backspace"
              : key === "."
                ? "Decimal point"
                : key
          }
          label={key === "backspace" ? <BackspaceGlyph /> : key}
          onPress={() => onKey(key)}
          onLongPress={key === "backspace" ? () => onKey("clear") : undefined}
        />
      ))}
    </div>
  );
}

export function AmountPathActions({
  zero,
  onOwed,
  onRecord,
}: {
  zero: boolean;
  onOwed: () => void;
  onRecord: () => void;
}) {
  const reduced = useReducedMotion();
  return (
    <div className="grid grid-cols-[1fr_1.4fr] gap-3 px-5 pb-6">
      <motion.button
        type="button"
        className="atlas-action border border-hair-strong text-bone"
        style={{ opacity: zero ? 0.38 : 1 }}
        whileTap={reduced ? undefined : { scale: 0.98 }}
        onClick={onOwed}
      >
        Owed
      </motion.button>
      <motion.button
        type="button"
        className="atlas-action border border-bone text-bone"
        style={{ opacity: zero ? 0.38 : 1 }}
        whileTap={reduced ? undefined : { scale: 0.98 }}
        onClick={onRecord}
      >
        Record →
      </motion.button>
    </div>
  );
}

export function AmountKeypad({
  value,
  defaultValue = "",
  onChange,
  onOwed,
  onRecord,
  captureKeyboard = true,
}: AmountKeypadProps) {
  const [uncontrolled, setUncontrolled] = useState(defaultValue);
  const raw = value ?? uncontrolled;
  const [shakeToken, setShakeToken] = useState(0);
  const zero = isZeroAmount(raw);

  const commit = useCallback(
    (next: string) => {
      if (value === undefined) setUncontrolled(next);
      onChange?.({ raw: next, cents: parseAmountCents(next) });
    },
    [onChange, value],
  );

  const reject = useCallback(() => {
    setShakeToken((n) => n + 1);
  }, []);

  const handleKey = useCallback(
    (key: AmountKey) => {
      const result = applyAmountKey(raw, key);
      if (!result.ok) {
        reject();
        return;
      }
      commit(result.raw);
    },
    [commit, raw, reject],
  );

  const submit = useCallback(
    (kind: "owed" | "record") => {
      const result = applyAmountSubmit(raw);
      if (!result.ok) {
        reject();
        return;
      }
      const cents = parseAmountCents(result.raw);
      if (kind === "owed") onOwed?.(cents);
      else onRecord?.(cents);
    },
    [onOwed, onRecord, raw, reject],
  );

  useEffect(() => {
    if (!captureKeyboard) return;
    function onKeyDown(event: KeyboardEvent) {
      if (isTypingTarget(event.target)) return;
      const key = eventToAmountKey(event);
      if (!key) return;
      event.preventDefault();
      handleKey(key);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [captureKeyboard, handleKey]);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex min-h-0 flex-1 items-center px-6">
        <AmountDisplay raw={raw} shakeToken={shakeToken} />
      </div>
      <AmountKeypadPad onKey={handleKey} />
      <AmountPathActions
        zero={zero}
        onOwed={() => submit("owed")}
        onRecord={() => submit("record")}
      />
    </div>
  );
}
