import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import {
  AnimatePresence,
  motion,
  useReducedMotion,
} from "motion/react";
import { listExit, motionOrReduced, rowSpring, SELECT_HOLD_MS } from "./motion.ts";
import {
  emptyPayerMessage,
  formatOwedList,
  hasBillingAccount,
  highlightName,
  payerDisplayName,
  payerInitials,
  rankPayers,
  type PayerPerson,
} from "./payer-search.ts";

export type PayerPickerProps = {
  people: PayerPerson[];
  query?: string;
  onQueryChange?: (query: string) => void;
  recentIds?: string[];
  selectedId?: string | null;
  onSelect: (person: PayerPerson) => void;
  onCreateAccount?: (person: PayerPerson) => void | Promise<void>;
  creatingId?: string | null;
  createError?: string | null;
  autoFocus?: boolean;
  /** Pay path advances after 220ms. Charge path only places the gold bar. */
  behavior?: "advance" | "select";
  selectionLayoutId?: string;
};

function Avatar({ initials }: { initials: string }) {
  return (
    <span
      aria-hidden="true"
      className="grid h-10 w-10 shrink-0 place-items-center border border-hair-strong font-atlas-mono text-[11px] tracking-[0.06em] text-bone"
    >
      {initials}
    </span>
  );
}

function HighlightedName({ name, query }: { name: string; query: string }) {
  const parts = highlightName(name, query);
  return (
    <span className="font-atlas text-[17px] leading-tight text-bone">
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

export function PayerPicker({
  people,
  query: queryProp,
  onQueryChange,
  recentIds = [],
  selectedId = null,
  onSelect,
  onCreateAccount,
  creatingId = null,
  createError = null,
  autoFocus = false,
  behavior = "advance",
  selectionLayoutId = "payer-sel",
}: PayerPickerProps) {
  const reduced = useReducedMotion();
  const reactId = useId();
  const inputId = `${reactId}-search`;
  const listId = `${reactId}-list`;
  const inputRef = useRef<HTMLInputElement>(null);
  const [internalQuery, setInternalQuery] = useState("");
  const [focusSearch, setFocusSearch] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const query = queryProp ?? internalQuery;
  const rows = useMemo(
    () => rankPayers(people, query, recentIds),
    [people, query, recentIds],
  );
  const barId = pendingId ?? selectedId;
  const rowKey = rows.map((row) => row.id).join("|");

  useEffect(() => {
    if (autoFocus) inputRef.current?.focus();
  }, [autoFocus]);

  useEffect(() => {
    const selectedIndex = barId
      ? rows.findIndex((row) => row.id === barId)
      : -1;
    if (selectedIndex >= 0) {
      setActiveIndex(selectedIndex);
      return;
    }
    setActiveIndex((index) => {
      if (rows.length === 0) return 0;
      return Math.min(index, rows.length - 1);
    });
  }, [barId, rowKey, rows]);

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

  function setQuery(next: string) {
    if (queryProp === undefined) setInternalQuery(next);
    onQueryChange?.(next);
  }

  function pick(person: PayerPerson) {
    if (!hasBillingAccount(person)) return;
    setPendingId(person.id);
    if (behavior === "select") {
      onSelect(person);
      return;
    }
    const wait = reduced ? 0 : SELECT_HOLD_MS;
    window.setTimeout(() => onSelect(person), wait);
  }

  function onSearchKeyDown(event: ReactKeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((index) => Math.min(index + 1, Math.max(rows.length - 1, 0)));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((index) => Math.max(index - 1, 0));
    } else if (event.key === "Home") {
      event.preventDefault();
      setActiveIndex(0);
    } else if (event.key === "End") {
      event.preventDefault();
      setActiveIndex(Math.max(rows.length - 1, 0));
    } else if (event.key === "Enter") {
      const person = rows[activeIndex];
      if (!person) return;
      event.preventDefault();
      if (!hasBillingAccount(person)) {
        void onCreateAccount?.(person);
        return;
      }
      pick(person);
    }
  }

  const empty = rows.length === 0;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="relative px-6">
        <label htmlFor={inputId} className="visually-hidden">
          Search people
        </label>
        <div className="flex items-center gap-3 py-3 text-bone">
          <svg
            aria-hidden="true"
            viewBox="0 0 16 16"
            className="h-4 w-4 stroke-stone fill-none"
          >
            <circle cx="7" cy="7" r="4.25" strokeWidth="1.2" />
            <path d="M10.2 10.2L14 14" strokeWidth="1.2" />
          </svg>
          <input
            ref={inputRef}
            id={inputId}
            type="text"
            value={query}
            autoComplete="off"
            spellCheck={false}
            placeholder=""
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={
              rows[activeIndex] ? `${reactId}-opt-${rows[activeIndex].id}` : undefined
            }
            role="combobox"
            aria-expanded={!empty}
            className="min-h-11 flex-1 bg-transparent font-atlas text-base text-bone caret-gold outline-none focus-visible:outline-none"
            onChange={(event) => setQuery(event.target.value)}
            onFocus={() => setFocusSearch(true)}
            onBlur={() => setFocusSearch(false)}
            onKeyDown={onSearchKeyDown}
          />
        </div>
        <span className="block h-px w-full bg-hair" />
        <motion.span
          aria-hidden="true"
          className="absolute bottom-0 left-6 right-6 h-px origin-left bg-gold"
          initial={false}
          animate={{ scaleX: focusSearch ? 1 : 0, opacity: focusSearch ? 1 : 0 }}
          transition={motionOrReduced(reduced, { duration: 0.25, ease: [0.16, 1, 0.3, 1] })}
        />
      </div>
      {createError ? (
        <p role="alert" className="px-6 pt-3 font-atlas text-sm text-bone">
          {createError}
        </p>
      ) : null}
      <div className="min-h-0 flex-1 overflow-y-auto px-6">
        {empty ? (
          <motion.p
            key={query}
            role="status"
            className="py-8 font-atlas text-sm text-stone"
            initial={reduced ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={motionOrReduced(reduced, { duration: 0.25, ease: [0.16, 1, 0.3, 1] })}
          >
            {emptyPayerMessage(query)}
          </motion.p>
        ) : (
          <ul id={listId} role="listbox" aria-label="People" className="py-2">
            <AnimatePresence mode="popLayout" initial={false}>
              {rows.map((person, index) => {
                const selected = barId === person.id;
                const owed = formatOwedList(person.balanceOwedCents);
                const creating = creatingId === person.id;
                const needsAccount = !hasBillingAccount(person);
                return (
                  <motion.li
                    key={person.id}
                    id={`${reactId}-opt-${person.id}`}
                    role="option"
                    aria-selected={selected}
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
                    onMouseEnter={() => setActiveIndex(index)}
                  >
                    {selected ? (
                      <motion.span
                        layoutId={selectionLayoutId}
                        className="absolute -left-6 top-3 h-10 w-px bg-gold"
                        transition={motionOrReduced(reduced, rowSpring)}
                        aria-hidden="true"
                      />
                    ) : null}
                    <div className="flex min-h-16 w-full items-center gap-3 py-2">
                      <button
                        type="button"
                        className="flex min-w-0 flex-1 items-center gap-3 text-left"
                        onClick={() => {
                          setActiveIndex(index);
                          if (needsAccount) return;
                          pick(person);
                        }}
                      >
                        <Avatar initials={payerInitials(person)} />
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
                      </button>
                      {needsAccount ? (
                        <button
                          type="button"
                          className="shrink-0 border border-hair-strong px-3 py-2 font-atlas text-[13px] text-bone"
                          aria-label={`Create account for ${payerDisplayName(person)}`}
                          aria-busy={creating}
                          disabled={creating || !onCreateAccount}
                          onClick={() => {
                            setActiveIndex(index);
                            if (!creating) void onCreateAccount?.(person);
                          }}
                        >
                          {creating ? "Creating…" : "Create account"}
                        </button>
                      ) : owed ? (
                        <span className="shrink-0 border-b border-gold pb-px font-atlas-mono text-[13px] tabular-nums text-bone">
                          {owed}
                        </span>
                      ) : null}
                    </div>
                  </motion.li>
                );
              })}
            </AnimatePresence>
          </ul>
        )}
      </div>
    </div>
  );
}
