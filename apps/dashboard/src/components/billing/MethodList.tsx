import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { FLOW_METHODS, type FlowMethodId } from "./flow-logic.ts";
import { digitSpring, motionOrReduced, rowSpring } from "./motion.ts";
import { AtlasAvatar } from "./atlas-ui.tsx";
import { payerDisplayName, payerInitials, type PayerPerson } from "./payer-search.ts";

export function MethodList({
  person,
  selectedId,
  otherNote,
  onSelect,
  onOtherNote,
}: {
  person: PayerPerson;
  selectedId: FlowMethodId | null;
  otherNote: string;
  onSelect: (id: FlowMethodId) => void;
  onOtherNote: (value: string) => void;
}) {
  const reduced = useReducedMotion();
  return (
    <div className="flex min-h-0 flex-1 flex-col px-6">
      <div className="flex items-center gap-3 py-4">
        <AtlasAvatar initials={payerInitials(person)} size={28} />
        <div className="min-w-0">
          <p className="truncate font-atlas text-[15px] text-bone">
            {payerDisplayName(person)}
          </p>
          <p className="font-atlas text-[13px] text-stone">
            {person.plan?.trim() || "No plan"}
          </p>
        </div>
      </div>
      <ul role="listbox" aria-label="Payment method" className="min-h-0 flex-1 overflow-y-auto">
        {FLOW_METHODS.map((method) => {
          const selected = selectedId === method.id;
          return (
            <li key={method.id} className="relative">
              {selected ? (
                <motion.span
                  layoutId="method"
                  className="absolute -left-6 top-3 h-8 w-px bg-gold"
                  transition={motionOrReduced(reduced, rowSpring)}
                  aria-hidden="true"
                />
              ) : null}
              <button
                type="button"
                role="option"
                aria-selected={selected}
                className="flex min-h-14 w-full items-center gap-4 text-left"
                onClick={() => onSelect(method.id)}
              >
                <span className="w-8 font-atlas-mono text-[11px] tracking-[0.14em] text-stone">
                  {method.index}
                </span>
                <span className="flex-1 font-atlas text-[16px] text-bone">
                  {method.label}
                </span>
                <motion.span
                  className="grid h-4 w-4 place-items-center text-[11px] text-bone"
                  animate={reduced ? undefined : { scale: selected ? 1 : 1 }}
                  transition={motionOrReduced(reduced, digitSpring)}
                  aria-hidden="true"
                >
                  {selected ? (
                    <motion.span
                      key="on"
                      initial={reduced ? false : { scale: 1.5, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      transition={motionOrReduced(reduced, digitSpring)}
                    >
                      ●
                    </motion.span>
                  ) : (
                    "○"
                  )}
                </motion.span>
              </button>
            </li>
          );
        })}
      </ul>
      <AnimatePresence initial={false}>
        {selectedId === "other" ? (
          <motion.div
            className="pb-3"
            initial={reduced ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={motionOrReduced(reduced, { duration: 0.25, ease: [0.16, 1, 0.3, 1] })}
          >
            <label htmlFor="method-note" className="visually-hidden">
              Note for other payment method
            </label>
            <input
              id="method-note"
              type="text"
              value={otherNote}
              placeholder="Note"
              className="w-full border-b border-hair bg-transparent py-3 font-atlas text-base text-bone caret-gold outline-none"
              onChange={(event) => onOtherNote(event.target.value)}
            />
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
