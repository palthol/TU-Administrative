import { useCallback, useEffect, useMemo, useState } from "react";
import { MotionConfig } from "motion/react";
import { printBillingDocument } from "../../lib/billing-docs/print.ts";
import { ReceiptDocument } from "../../lib/billing-docs/ReceiptDocument.tsx";
import type { PaymentMethod, Receipt } from "../../lib/billing-docs/types.ts";
import {
  applyLedgerInvoiceUpdate,
  applyLedgerScheduleUpdate,
  fetchPersonLedger,
  listBillingPeople,
  resultMessage,
  unavailableMessage,
  type Connection,
  type LedgerInvoice,
  type PersonLedger,
  type UpdatedSubscriptionSchedule,
} from "../../lib/billing-ledger.ts";
import type { Account, Staff } from "../../lib/operator.ts";
import { BillingDesktop, type BillingDestination } from "./BillingDesktop.tsx";
import {
  buildReceiptDocument,
  type BillingPath,
} from "./flow-logic.ts";
import { PhoneFlow, type PhoneFlowSubmitters } from "./PhoneFlow.tsx";
import { payerDisplayName, type PayerPerson } from "./payer-search.ts";

function useDesktopBilling() {
  const [desktop, setDesktop] = useState(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia("(min-width: 1024px)").matches,
  );
  useEffect(() => {
    const media = window.matchMedia("(min-width: 1024px)");
    const onChange = () => setDesktop(media.matches);
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);
  return desktop;
}

function useReducedFlag() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setReduced(params.has("reduced"));
  }, []);
  return reduced;
}

function methodFromLedger(
  method: string,
  notes: string | null,
): PaymentMethod {
  if (method === "cash" || method === "card") return method;
  const note = (notes ?? "").toLowerCase();
  if (note.startsWith("venmo")) return "venmo";
  if (note.startsWith("zelle")) return "zelle";
  if (note.startsWith("cash app")) return "cashapp";
  return "other";
}

function receiptFromLedger(
  person: PayerPerson,
  ledger: PersonLedger,
  paymentId: string,
): Receipt | null {
  const payment = ledger.payments.find((row) => row.id === paymentId);
  if (!payment) return null;
  const rec = ledger.receipts.find((row) => row.payment_id === paymentId);
  return buildReceiptDocument({
    receiptId: rec?.id ?? payment.id,
    receiptCode: rec ? String(rec.receipt_number ?? rec.id) : payment.id,
    paymentId: payment.id,
    accountId: payment.account_id ?? person.accountId ?? person.id,
    amountCents: payment.amount_cents,
    method: methodFromLedger(payment.method, payment.notes),
    paidAt: payment.paid_at ?? payment.created_at ?? new Date().toISOString(),
    issuedBy: rec?.issued_by ?? "Staff",
    notes: payment.notes,
    payerName: payerDisplayName(person),
    planName: ledger.plan_name ?? person.plan,
    balanceRemainingCents: ledger.balance_owed_cents,
    allocations: payment.allocations.map((row) => ({
      charge_id: row.charge_id,
      amount_cents: row.amount_cents,
    })),
  });
}

export function BillingPage({
  connection,
  staff,
  receiptsUrl,
  payer = null,
  onNavigate,
  submitters,
  people: peopleProp,
}: {
  connection: Connection;
  staff: Staff;
  receiptsUrl: string | null;
  payer?: Account | null;
  onNavigate: (name: BillingDestination) => void;
  submitters?: PhoneFlowSubmitters;
  people?: PayerPerson[];
}) {
  const desktop = useDesktopBilling();
  const reducedQuery = useReducedFlag();
  const [people, setPeople] = useState<PayerPerson[]>(peopleProp ?? []);
  const [status, setStatus] = useState<"loading" | "ready" | "unavailable" | "error">(
    peopleProp ? "ready" : "loading",
  );
  const [loadError, setLoadError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<PayerPerson | null>(null);
  const [ledger, setLedger] = useState<PersonLedger | null>(null);
  const [ledgerLoading, setLedgerLoading] = useState(false);
  const [ledgerError, setLedgerError] = useState<string | null>(null);
  const [sheet, setSheet] = useState<BillingPath | null>(null);
  const [printReceipt, setPrintReceipt] = useState<Receipt | null>(null);
  const issuedBy = staff.display_name;

  const loadPeople = useCallback(
    async (signal?: AbortSignal) => {
      if (peopleProp) {
        setPeople(peopleProp);
        setStatus("ready");
        return;
      }
      setStatus("loading");
      const result = await listBillingPeople(connection, signal);
      if (signal?.aborted || result.kind === "aborted") return;
      if (result.kind === "unavailable") {
        setStatus("unavailable");
        setLoadError(unavailableMessage());
        return;
      }
      if (result.kind !== "ok") {
        setStatus("error");
        setLoadError(resultMessage(result, "Unable to load billing people."));
        return;
      }
      setPeople(result.value);
      setStatus("ready");
      setLoadError(null);
    },
    [connection, peopleProp],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadPeople(controller.signal);
    return () => controller.abort();
  }, [loadPeople]);

  useEffect(() => {
    if (!payer?.account_id || !people.length) return;
    const match = people.find((row) => row.accountId === payer.account_id);
    if (match) setSelected(match);
  }, [payer?.account_id, people]);

  const loadLedger = useCallback(
    async (person: PayerPerson) => {
      setLedgerLoading(true);
      setLedgerError(null);
      const result = await fetchPersonLedger(connection, person.id);
      setLedgerLoading(false);
      if (result.kind === "unavailable") {
        setLedger(null);
        setLedgerError(unavailableMessage());
        return;
      }
      if (result.kind !== "ok") {
        setLedger(null);
        setLedgerError(resultMessage(result, "Unable to load this ledger."));
        return;
      }
      setLedger(result.value);
      setPeople((rows) =>
        rows.map((row) =>
          row.id === person.id
            ? {
                ...row,
                plan: result.value.plan_name ?? row.plan,
                balanceOwedCents: result.value.balance_owed_cents,
                accountId: result.value.account?.account_id ?? row.accountId,
                accountName:
                  result.value.account?.primary_contact_name ?? row.accountName,
              }
            : row,
        ),
      );
    },
    [connection],
  );

  useEffect(() => {
    if (!selected) {
      setLedger(null);
      return;
    }
    void loadLedger(selected);
  }, [loadLedger, selected]);

  const phonePeople = useMemo(() => people, [people]);

  async function openReceipt(paymentId: string) {
    if (!selected || !ledger) return;
    const receipt = receiptFromLedger(selected, ledger, paymentId);
    if (!receipt) return;
    setPrintReceipt(receipt);
    printBillingDocument("receipt");
  }

  const body =
    status === "unavailable" || status === "error" ? (
      <div className="billing-atlas flex h-dvh flex-col items-start justify-center bg-cellar px-8 text-bone">
        <h1 className="font-display text-4xl font-medium">Billing</h1>
        <p className="mt-4 max-w-md font-atlas text-stone" role="alert">
          {loadError}
        </p>
        <button
          type="button"
          className="atlas-action mt-6 border border-bone px-5 text-bone"
          onClick={() => void loadPeople()}
        >
          Retry
        </button>
        {receiptsUrl ? (
          <a
            href={receiptsUrl}
            className="mt-6 font-atlas text-sm text-stone underline decoration-hair underline-offset-4"
          >
            Open separate receipts tool
          </a>
        ) : null}
      </div>
    ) : desktop ? (
      <BillingDesktop
        staff={staff}
        receiptsUrl={receiptsUrl}
        showSidebar={false}
        people={phonePeople}
        query={query}
        onQueryChange={setQuery}
        selected={selected}
        ledger={ledger}
        ledgerLoading={ledgerLoading || status === "loading"}
        ledgerError={ledgerError}
        connection={connection}
        issuedBy={issuedBy}
        submitters={submitters}
        sheet={sheet}
        onNavigate={onNavigate}
        onSelect={setSelected}
        onOpenSheet={(path) => {
          if (!selected) return;
          setSheet(path);
        }}
        onCloseSheet={() => setSheet(null)}
        onComplete={() => {
          if (selected) void loadLedger(selected);
          void loadPeople();
        }}
        onOpenReceipt={(paymentId) => void openReceipt(paymentId)}
        onInvoiceUpdated={(invoice: LedgerInvoice) => {
          setLedger((current) =>
            current ? applyLedgerInvoiceUpdate(current, invoice) : current,
          );
        }}
        onScheduleUpdated={(schedule: UpdatedSubscriptionSchedule) => {
          setLedger((current) =>
            current ? applyLedgerScheduleUpdate(current, schedule) : current,
          );
        }}
      />
    ) : (
      <div className="h-[min(844px,calc(100dvh-8rem))] min-h-[640px]">
        <PhoneFlow
          people={phonePeople}
          connection={connection}
          issuedBy={issuedBy}
          submitters={submitters}
          initialPerson={selected}
          onClose={() => onNavigate("Today")}
          onComplete={() => void loadPeople()}
          onPeopleChange={setPeople}
        />
      </div>
    );

  return (
    <MotionConfig reducedMotion={reducedQuery ? "always" : "user"}>
      {body}
      {printReceipt ? (
        <div className="sr-only">
          <ReceiptDocument receipt={printReceipt} view="print" showChrome={false} />
        </div>
      ) : null}
    </MotionConfig>
  );
}
