import { useEffect } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import type { Staff } from "../../lib/operator.ts";
import type {
  BillingResult,
  LedgerInvoice,
  PersonLedger,
  UpdatedSubscriptionSchedule,
} from "../../lib/billing-ledger.ts";
import { HairRule } from "./atlas-ui.tsx";
import { DetailPane } from "./DetailPane.tsx";
import { PeopleList } from "./PeopleList.tsx";
import { PhoneFlow, type PhoneFlowSubmitters } from "./PhoneFlow.tsx";
import { motionOrReduced, riseSpring } from "./motion.ts";
import type { BillingPath } from "./flow-logic.ts";
import type { PayerPerson } from "./payer-search.ts";
import type { Connection } from "../../lib/billing-ledger.ts";

export type BillingDestination =
  | "Today"
  | "People"
  | "Enrollment"
  | "Billing"
  | "Classes"
  | "More";

const NAV: Array<{ id: BillingDestination; index: string; label: string }> = [
  { id: "Enrollment", index: "01", label: "Enrollment" },
  { id: "Billing", index: "02", label: "Billing" },
  { id: "People", index: "03", label: "People" },
  { id: "Classes", index: "04", label: "Classes" },
  { id: "More", index: "05", label: "Settings" },
];

export function BillingSidebar({
  staff,
  receiptsUrl,
  onNavigate,
}: {
  staff: Staff;
  receiptsUrl: string | null;
  onNavigate: (name: BillingDestination) => void;
}) {
  return (
    <aside className="flex h-full flex-col px-5 py-8">
      <button
        type="button"
        className="text-left"
        onClick={() => onNavigate("Today")}
      >
        <p className="font-display text-[28px] font-medium leading-[0.95] text-bone">
          Temple
          <br />
          Underground
        </p>
        <p className="mt-2 font-atlas-mono text-[11px] tracking-[0.18em] text-stone">
          ADMIN
        </p>
      </button>
      <nav className="mt-12 grid gap-1" aria-label="Billing navigation">
        {NAV.map((item) => {
          const active = item.id === "Billing";
          return (
            <a
              key={item.id}
              href={`#${item.id.toLowerCase()}`}
              aria-current={active ? "page" : undefined}
              className="relative flex min-h-11 items-center gap-3 px-1 font-atlas text-[15px] text-stone"
              onClick={(event) => {
                event.preventDefault();
                onNavigate(item.id);
              }}
            >
              {active ? (
                <span
                  className="absolute -left-5 top-2 h-7 w-px bg-gold"
                  aria-hidden="true"
                />
              ) : null}
              <span className="font-atlas-mono text-[11px] tracking-[0.14em]">
                {item.index}
              </span>
              <span className={active ? "text-bone" : undefined}>{item.label}</span>
            </a>
          );
        })}
      </nav>
      <div className="mt-auto">
        <p className="font-atlas text-[15px] text-bone">{staff.display_name}</p>
        <p className="font-atlas-mono text-[11px] tracking-[0.16em] text-stone">
          {staff.role.replace("_", " ").toUpperCase()}
        </p>
        {receiptsUrl ? (
          <a
            href={receiptsUrl}
            className="mt-4 inline-block font-atlas text-sm text-stone underline decoration-hair underline-offset-4 hover:decoration-gold"
          >
            Receipts tool
          </a>
        ) : null}
      </div>
    </aside>
  );
}

export function BillingDesktop({
  staff,
  receiptsUrl,
  showSidebar = true,
  people,
  query,
  onQueryChange,
  selected,
  ledger,
  ledgerLoading,
  ledgerError,
  connection,
  issuedBy,
  submitters,
  sheet,
  onNavigate,
  onSelect,
  onOpenSheet,
  onCloseSheet,
  onComplete,
  onOpenReceipt,
  onInvoiceUpdated,
  onMarkSent,
  onScheduleUpdated,
  onUpdateSchedule,
}: {
  staff: Staff;
  receiptsUrl: string | null;
  showSidebar?: boolean;
  people: PayerPerson[];
  query: string;
  onQueryChange: (query: string) => void;
  selected: PayerPerson | null;
  ledger: PersonLedger | null;
  ledgerLoading: boolean;
  ledgerError: string | null;
  connection: Connection;
  issuedBy: string;
  submitters?: PhoneFlowSubmitters;
  sheet: BillingPath | null;
  onNavigate: (name: BillingDestination) => void;
  onSelect: (person: PayerPerson) => void;
  onOpenSheet: (path: BillingPath) => void;
  onCloseSheet: () => void;
  onComplete: () => void;
  onOpenReceipt: (paymentId: string) => void;
  onInvoiceUpdated?: (invoice: LedgerInvoice) => void;
  onMarkSent?: (invoiceId: string) => Promise<BillingResult<LedgerInvoice>>;
  onScheduleUpdated?: (schedule: UpdatedSubscriptionSchedule) => void;
  onUpdateSchedule?: (
    subscriptionId: string,
    input: { billing_day: number | null; next_charge_date: string | null },
  ) => Promise<BillingResult<UpdatedSubscriptionSchedule>>;
}) {
  const reduced = useReducedMotion();
  useEffect(() => {
    if (!sheet) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onCloseSheet();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onCloseSheet, sheet]);
  return (
    <div
      className={`billing-atlas relative overflow-hidden bg-cellar text-bone ${
        showSidebar
          ? "h-dvh"
          : "h-[min(900px,calc(100dvh-8rem))] min-h-[640px]"
      }`}
    >
      <div
        className={`grid h-full min-h-0 ${
          showSidebar
            ? "grid-cols-[232px_440px_1fr]"
            : "grid-cols-[minmax(280px,440px)_1fr]"
        }`}
      >
      {showSidebar ? (
      <BillingSidebar
        staff={staff}
        receiptsUrl={receiptsUrl}
        onNavigate={onNavigate}
      />
      ) : null}
      <PeopleList
        people={people}
        selectedId={selected?.id ?? null}
        onSelect={onSelect}
        query={query}
        onQueryChange={onQueryChange}
        receiptsUrl={showSidebar ? null : receiptsUrl}
      />
      <DetailPane
        person={selected}
        ledger={ledger}
        loading={ledgerLoading}
        error={ledgerError}
        connection={connection}
        onNewCharge={() => onOpenSheet("charge")}
        onRecordPayment={() => onOpenSheet("pay")}
        onOpenReceipt={onOpenReceipt}
        onInvoiceUpdated={onInvoiceUpdated}
        onMarkSent={onMarkSent}
        onScheduleUpdated={onScheduleUpdated}
        onUpdateSchedule={onUpdateSchedule}
      />
      </div>
      <HairRule
        crosshairs={showSidebar ? "columns" : false}
        className="pointer-events-none absolute left-0 right-0 top-24 z-10"
      />
      {showSidebar ? (
        <span className="pointer-events-none absolute bottom-0 left-[232px] top-0 w-px bg-hair" />
      ) : null}
      <span
        className={`pointer-events-none absolute bottom-0 top-0 w-px bg-hair ${
          showSidebar ? "left-[672px]" : "left-[440px]"
        }`}
      />
      <AnimatePresence>
        {sheet && selected ? (
          <>
            <motion.button
              type="button"
              aria-label="Close billing flow"
              className="absolute inset-0 z-20 bg-cellar/40"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={onCloseSheet}
            />
            <motion.div
              className="absolute bottom-0 right-0 top-0 z-30 w-[390px] max-w-full border-l border-hair bg-cellar"
              initial={reduced ? { opacity: 0 } : { x: 40, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              exit={reduced ? { opacity: 0 } : { x: 24, opacity: 0 }}
              transition={motionOrReduced(reduced, riseSpring)}
            >
              <PhoneFlow
                people={people}
                connection={connection}
                issuedBy={issuedBy}
                submitters={submitters}
                initialPerson={selected}
                initialPath={sheet}
                onClose={onCloseSheet}
                onComplete={onComplete}
              />
            </motion.div>
          </>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
