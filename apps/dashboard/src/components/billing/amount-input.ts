export const MAX_INTEGER_DIGITS = 5;
export const MAX_FRACTION_DIGITS = 2;

export const AMOUNT_KEYS = [
  "1",
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
  ".",
  "0",
  "backspace",
] as const;

export type AmountKey = (typeof AMOUNT_KEYS)[number] | "clear";

export type AmountReject =
  | "extra_fraction"
  | "second_dot"
  | "too_many_integer"
  | "empty_backspace"
  | "zero_submit";

export type AmountApply =
  | { ok: true; raw: string }
  | { ok: false; reason: AmountReject; raw: string };

export type AmountGlyph = {
  key: string;
  char: string;
  kind: "digit" | "comma" | "dot" | "frac";
};

export type AmountSplit = {
  integer: string;
  fraction: string;
  hasDot: boolean;
};

export function splitAmount(raw: string): AmountSplit {
  const dot = raw.indexOf(".");
  if (dot === -1) {
    return { integer: raw, fraction: "", hasDot: false };
  }
  return {
    integer: raw.slice(0, dot),
    fraction: raw.slice(dot + 1),
    hasDot: true,
  };
}

export function integerDigitCount(raw: string): number {
  const { integer } = splitAmount(raw);
  if (!integer || integer === "0") return integer ? 1 : 0;
  return integer.length;
}

export function parseAmountCents(raw: string): number {
  if (!raw) return 0;
  const { integer, fraction } = splitAmount(raw);
  const dollars = integer ? Number(integer) : 0;
  const padded = `${fraction}00`.slice(0, 2);
  const cents = padded ? Number(padded) : 0;
  if (!Number.isSafeInteger(dollars) || !Number.isSafeInteger(cents)) return 0;
  return dollars * 100 + cents;
}

export function isZeroAmount(raw: string): boolean {
  return parseAmountCents(raw) === 0;
}

export function formatIntegerCommas(integer: string): string {
  if (!integer) return "";
  const digits = integer.replace(/^0+(?=\d)/, "") || integer;
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

export function amountGlyphs(raw: string): AmountGlyph[] {
  if (!raw) return [];
  const { integer, fraction, hasDot } = splitAmount(raw);
  const intDigits = integer || (hasDot ? "0" : "");
  const withCommas = formatIntegerCommas(intDigits);
  const glyphs: AmountGlyph[] = [];
  let fromRight = intDigits.length - 1;
  for (const char of withCommas) {
    if (char === ",") {
      glyphs.push({
        key: `c${fromRight + 1}`,
        char: ",",
        kind: "comma",
      });
      continue;
    }
    glyphs.push({ key: `d${fromRight}`, char, kind: "digit" });
    fromRight -= 1;
  }
  if (hasDot) glyphs.push({ key: "dot", char: ".", kind: "dot" });
  fraction.split("").forEach((char, index) => {
    glyphs.push({ key: `f${index}`, char, kind: "frac" });
  });
  return glyphs;
}

export function amountFontSize(
  raw: string,
  variant: "amount" | "who" | "result" = "amount",
): number {
  if (variant === "who") return 48;
  if (variant === "result") return 64;
  const digits = integerDigitCount(raw);
  if (digits >= 5) return 78;
  if (digits >= 4) return 92;
  return 112;
}

function applyDigit(raw: string, digit: string): AmountApply {
  const { integer, fraction, hasDot } = splitAmount(raw);
  if (hasDot) {
    if (fraction.length >= MAX_FRACTION_DIGITS) {
      return { ok: false, reason: "extra_fraction", raw };
    }
    return { ok: true, raw: `${integer}.${fraction}${digit}` };
  }
  if (!raw || raw === "0") {
    return { ok: true, raw: digit === "0" ? "0" : digit };
  }
  if (integer.length >= MAX_INTEGER_DIGITS) {
    return { ok: false, reason: "too_many_integer", raw };
  }
  return { ok: true, raw: `${raw}${digit}` };
}

function applyDot(raw: string): AmountApply {
  if (raw.includes(".")) return { ok: false, reason: "second_dot", raw };
  if (!raw) return { ok: true, raw: "0." };
  return { ok: true, raw: `${raw}.` };
}

function applyBackspace(raw: string): AmountApply {
  if (!raw) return { ok: false, reason: "empty_backspace", raw: "" };
  return { ok: true, raw: raw.slice(0, -1) };
}

export function applyAmountKey(raw: string, key: AmountKey): AmountApply {
  if (key === "clear") return { ok: true, raw: "" };
  if (key === "backspace") return applyBackspace(raw);
  if (key === ".") return applyDot(raw);
  if (/^[0-9]$/.test(key)) return applyDigit(raw, key);
  return { ok: true, raw };
}

export function applyAmountSubmit(raw: string): AmountApply {
  if (isZeroAmount(raw)) return { ok: false, reason: "zero_submit", raw };
  return { ok: true, raw };
}

export function eventToAmountKey(event: KeyboardEvent): AmountKey | null {
  if (event.key === "Backspace") return "backspace";
  if (event.key === "Escape") return "clear";
  if (event.key === "." || event.key === ",") return ".";
  if (/^[0-9]$/.test(event.key)) return event.key as AmountKey;
  return null;
}

export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    target.isContentEditable
  );
}
