import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { barSpring, listExit, motionOrReduced, rowSpring } from "./motion.ts";
import { AtlasAvatar } from "./atlas-ui.tsx";
import {
  desktopZeroBalance,
  formatUsdList,
  formatUsdListMoney,
} from "./flow-logic.ts";
import {
  emptyPayerMessage,
  highlightName,
  matchesPayerQuery,
  payerDisplayName,
  payerInitials,
  type PayerPerson,
} from "./payer-search.ts";

export function filterBillingPeople(
  people: PayerPerson[],
  query: string,
): PayerPerson[] {
  return people.filter((person) => matchesPayerQuery(person, query));
}

export function filteredOwedTotal(people: PayerPerson[]): number {
  return people.reduce(
    (sum, person) => sum + Math.max(0, person.balanceOwedCents),
    0,
  );
}

function HighlightedName({ name, query }: { name: string; query: string }) {
  const parts = highlightName(name, query);
  return (
    <span className="font-atlas text-[16px] leading-tight text-bone">
      {parts.map((part, index) =>
        part.match ? (
          <span
            key={`${part.text}-${index}`}
            className="border-b border-gold pb-px"
          >
            {part.text}
          </span>
        ) : (
          <span key={`${part.text}-${index}`}>{part.text}</span>
        ),
      )}
    </span>
  );
}

export function PeopleList({
  people,
  selectedId,
  onSelect,
  query,
  onQueryChange,
  receiptsUrl = null,
}: {
  people: PayerPerson[];
  selectedId: string | null;
  onSelect: (person: PayerPerson) => void;
  query: string;
  onQueryChange: (query: string) => void;
  receiptsUrl?: string | null;
}) {
  const reduced = useReducedMotion();
  const inputRef = useRef<HTMLInputElement>(null);
  const [focusSearch, setFocusSearch] = useState(false);
  const rows = useMemo(() => filterBillingPeople(people, query), [people, query]);
  const owed = filteredOwedTotal(rows);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }
      const target = event.target;
      if (target instanceof HTMLElement) {
        const tag = target.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || target.isContentEditable) {
          return;
        }
      }
      event.preventDefault();
      inputRef.current?.focus();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <section className="flex h-full min-h-0 flex-col" aria-label="People">
      <header className="flex h-24 items-end justify-between gap-3 px-6 pb-4">
        <div>
          <h1 className="font-display text-[34px] font-medium leading-none text-bone">
            Billing
          </h1>
          {receiptsUrl ? (
            <a
              href={receiptsUrl}
              className="mt-2 inline-block font-atlas text-sm text-stone underline decoration-hair underline-offset-4 hover:decoration-gold"
            >
              Open separate receipts tool
            </a>
          ) : null}
        </div>
        <p className="font-atlas-mono text-[11px] tracking-[0.14em] text-stone">
          {formatUsdListMoney(owed)} OWED
        </p>
      </header>
      <div className="relative px-6">
        <label htmlFor="billing-people-search" className="visually-hidden">
          Search people
        </label>
        <input
          ref={inputRef}
          id="billing-people-search"
          type="text"
          value={query}
          autoComplete="off"
          spellCheck={false}
          className="h-12 w-full bg-transparent font-atlas text-base text-bone caret-gold outline-none"
          onChange={(event) => onQueryChange(event.target.value)}
          onFocus={() => setFocusSearch(true)}
          onBlur={() => setFocusSearch(false)}
        />
        {!focusSearch && !query ? (
          <span className="pointer-events-none absolute right-6 top-3 font-atlas-mono text-[11px] tracking-[0.16em] text-stone">
            /
          </span>
        ) : null}
        <span className="block h-px w-full bg-hair" />
        <motion.span
          aria-hidden="true"
          className="absolute bottom-0 left-6 right-6 h-px origin-left bg-gold"
          initial={false}
          animate={{ scaleX: focusSearch ? 1 : 0, opacity: focusSearch ? 1 : 0 }}
          transition={motionOrReduced(reduced, { duration: 0.25, ease: [0.16, 1, 0.3, 1] })}
        />
      </div>
      <div className="flex items-center justify-between px-6 py-3 font-atlas-mono text-[11px] tracking-[0.14em] text-stone">
        <span>{String(rows.length).padStart(2, "0")}</span>
        <span>OWED</span>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-6">
        {rows.length === 0 ? (
          <p className="py-8 font-atlas text-sm text-stone" role="status">
            {emptyPayerMessage(query)}
          </p>
        ) : (
          <ul>
            <AnimatePresence mode="popLayout" initial={false}>
              {rows.map((person) => {
                const selected = selectedId === person.id;
                const zero = desktopZeroBalance(person.balanceOwedCents);
                return (
                  <motion.li
                    key={person.id}
                    layout="position"
                    className="relative"
                    initial={reduced ? false : { y: 8, opacity: 0 }}
                    animate={{ y: 0, opacity: 1, x: 0 }}
                    exit={
                      reduced
                        ? { opacity: 0 }
                        : { x: -16, opacity: 0, transition: listExit }
                    }
                    transition={motionOrReduced(reduced, rowSpring)}
                  >
                    {selected ? (
                      <motion.span
                        layoutId="desk-sel"
                        className="absolute -left-6 top-2.5 h-10 w-px bg-gold"
                        transition={motionOrReduced(reduced, barSpring)}
                        aria-hidden="true"
                      />
                    ) : null}
                    <button
                      type="button"
                      className="flex h-[60px] w-full items-center gap-3 text-left"
                      onClick={() => onSelect(person)}
                    >
                      <AtlasAvatar initials={payerInitials(person)} size={32} />
                      <motion.span
                        className="min-w-0 flex-1"
                        animate={{ x: selected && !reduced ? 2 : 0 }}
                        transition={motionOrReduced(reduced, rowSpring)}
                      >
                        <HighlightedName
                          name={payerDisplayName(person)}
                          query={query}
                        />
                        <span className="mt-0.5 block font-atlas text-[13px] text-stone">
                          {person.plan?.trim() || "No plan"}
                        </span>
                      </motion.span>
                      <span
                        className={`shrink-0 font-atlas-mono text-[13px] tabular-nums ${
                          zero ? "text-stone/50" : "text-bone"
                        }`}
                      >
                        {formatUsdList(zero ? 0 : person.balanceOwedCents)}
                      </span>
                    </button>
                  </motion.li>
                );
              })}
            </AnimatePresence>
          </ul>
        )}
      </div>
    </section>
  );
}
