import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  formatBillingDate,
  paymentMethodLabel,
} from "../../lib/billing-docs/format.ts";
import {
  markInvoiceSent,
  resultMessage,
  type BillingResult,
  type Connection,
  type LedgerInvoice,
  type PersonLedger,
} from "../../lib/billing-ledger.ts";
import { HairRule } from "./atlas-ui.tsx";
import {
  formatUsdListMoney,
} from "./flow-logic.ts";
import { InvoiceStatus } from "./InvoiceStatus.tsx";
import {
  atlasInvoiceStatus,
  formatInvoiceSentAt,
  isOpenAtlasInvoice,
} from "./invoice-status.ts";
import { fade, motionOrReduced, paneIn, paneOut } from "./motion.ts";
import { payerDisplayName, payerInitials, type PayerPerson } from "./payer-search.ts";

function Fact({
  label,
  value,
  gold = false,
  delay,
}: {
  label: string;
  value: string;
  gold?: boolean;
  delay: number;
}) {
  const reduced = useReducedMotion();
  return (
    <motion.div
      initial={reduced ? false : { y: 6, opacity: 0, filter: "blur(4px)" }}
      animate={{ y: 0, opacity: 1, filter: "blur(0px)" }}
      transition={motionOrReduced(reduced, { ...fade, delay })}
    >
      <p className="font-atlas-mono text-[11px] tracking-[0.14em] text-stone">
        {label}
      </p>
      <p
        className={`mt-1 font-display text-[44px] font-medium leading-none text-bone ${
          gold ? "inline-block border-b border-gold pb-1" : ""
        }`}
      >
        {value}
      </p>
    </motion.div>
  );
}

function Meta({
  label,
  value,
  delay,
}: {
  label: string;
  value: string;
  delay: number;
}) {
  const reduced = useReducedMotion();
  return (
    <motion.div
      initial={reduced ? false : { y: 6, opacity: 0, filter: "blur(4px)" }}
      animate={{ y: 0, opacity: 1, filter: "blur(0px)" }}
      transition={motionOrReduced(reduced, { ...fade, delay })}
    >
      <p className="font-atlas-mono text-[11px] tracking-[0.14em] text-stone">
        {label}
      </p>
      <p className="mt-1 font-atlas text-[15px] text-bone">{value}</p>
    </motion.div>
  );
}

function latestPayment(ledger: PersonLedger | null) {
  if (!ledger?.payments.length) return null;
  return [...ledger.payments].sort((a, b) =>
    String(b.paid_at || b.created_at || "").localeCompare(
      String(a.paid_at || a.created_at || ""),
    ),
  )[0];
}

function nextInvoice(invoices: LedgerInvoice[]) {
  const open = invoices.filter((row) =>
    isOpenAtlasInvoice(atlasInvoiceStatus(row.status)),
  );
  if (!open.length) return null;
  return [...open].sort((a, b) =>
    String(a.due_at || "").localeCompare(String(b.due_at || "")),
  )[0];
}

function nextInvoiceValue(invoice: LedgerInvoice | null): string {
  if (!invoice) return "None scheduled";
  const due = invoice.due_at ? formatBillingDate(invoice.due_at) : "";
  const sent = formatInvoiceSentAt(invoice.sent_at);
  if (due && sent) return `${due} · ${sent}`;
  if (due) return due;
  if (sent) return sent;
  return "None scheduled";
}

function mergeInvoiceRows(
  invoices: LedgerInvoice[],
  overrides: Record<string, LedgerInvoice>,
): LedgerInvoice[] {
  return invoices.map((row) => overrides[row.id] ?? row);
}

export function PersonDetail({
  person,
  ledger,
  loading,
  error,
  connection = null,
  onNewCharge,
  onRecordPayment,
  onOpenReceipt,
  onInvoiceUpdated,
  onMarkSent,
}: {
  person: PayerPerson;
  ledger: PersonLedger | null;
  loading: boolean;
  error: string | null;
  connection?: Connection | null;
  onNewCharge: () => void;
  onRecordPayment: () => void;
  onOpenReceipt: (paymentId: string) => void;
  onInvoiceUpdated?: (invoice: LedgerInvoice) => void;
  onMarkSent?: (invoiceId: string) => Promise<BillingResult<LedgerInvoice>>;
}) {
  const reduced = useReducedMotion();
  const [invoiceOverrides, setInvoiceOverrides] = useState<
    Record<string, LedgerInvoice>
  >({});
  const [markingId, setMarkingId] = useState<string | null>(null);
  const [markError, setMarkError] = useState<{
    id: string;
    message: string;
  } | null>(null);

  useEffect(() => {
    setInvoiceOverrides({});
    setMarkingId(null);
    setMarkError(null);
  }, [person.id]);

  const invoices = useMemo(
    () => mergeInvoiceRows(ledger?.invoices ?? [], invoiceOverrides),
    [invoiceOverrides, ledger?.invoices],
  );
  const balance = ledger?.balance_owed_cents ?? person.balanceOwedCents;
  const plan = ledger?.plan_name ?? person.plan;
  const planPrice = ledger?.plan_price_cents;
  const last = latestPayment(ledger);
  const upcoming = nextInvoice(invoices);
  const memberCode = payerInitials(person);

  async function markSent(invoiceId: string) {
    const run =
      onMarkSent ??
      (connection ? (id: string) => markInvoiceSent(connection, id) : null);
    if (!run || markingId) return;
    setMarkingId(invoiceId);
    setMarkError(null);
    const result = await run(invoiceId);
    setMarkingId(null);
    if (result.kind !== "ok") {
      setMarkError({
        id: invoiceId,
        message: resultMessage(result, "Unable to mark this invoice as sent."),
      });
      return;
    }
    setInvoiceOverrides((current) => ({
      ...current,
      [result.value.id]: result.value,
    }));
    onInvoiceUpdated?.(result.value);
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex h-24 items-end justify-between gap-4 px-8 pb-4">
        <p className="font-atlas-mono text-[11px] tracking-[0.16em] text-stone">
          PEOPLE / {memberCode}
        </p>
        <div className="flex gap-3">
          <button
            type="button"
            className="atlas-action min-w-[8.5rem] border border-hair-strong px-4 text-bone"
            onClick={onNewCharge}
          >
            New charge
          </button>
          <button
            type="button"
            className="atlas-action min-w-[11rem] border border-bone px-4 text-bone"
            onClick={onRecordPayment}
          >
            Record payment →
          </button>
        </div>
      </header>
      <HairRule />
      <div className="min-h-0 flex-1 overflow-y-auto px-8 py-8">
        {error ? (
          <p role="alert" className="font-atlas text-sm text-bone">
            {error}
          </p>
        ) : null}
        {loading && !ledger ? (
          <p className="font-atlas text-sm text-stone">Loading ledger…</p>
        ) : null}
        <motion.p
          className="font-atlas-mono text-[11px] tracking-[0.16em] text-stone"
          initial={reduced ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
        >
          MEMBER
        </motion.p>
        <motion.h2
          className="mt-2 max-w-full break-words font-display text-[72px] font-medium leading-[0.9] text-bone"
          initial={reduced ? false : { y: 6, opacity: 0, filter: "blur(4px)" }}
          animate={{ y: 0, opacity: 1, filter: "blur(0px)" }}
          transition={motionOrReduced(reduced, fade)}
        >
          {payerDisplayName(person)}
        </motion.h2>
        <div className="mt-10 grid gap-8">
          <Fact
            label="BALANCE OWED"
            value={formatUsdListMoney(balance)}
            gold={balance > 0}
            delay={0.06}
          />
          <Meta
            label="PLAN"
            value={
              plan
                ? planPrice != null
                  ? `${plan} · ${formatUsdListMoney(planPrice)}`
                  : plan
                : "No plan"
            }
            delay={0.12}
          />
          <Meta
            label="NEXT INVOICE"
            value={nextInvoiceValue(upcoming)}
            delay={0.18}
          />
          <Meta
            label="LAST PAYMENT"
            value={
              last
                ? `${formatUsdListMoney(last.amount_cents)} · ${paymentMethodLabel(last.method)}${
                    last.paid_at ? ` · ${formatBillingDate(last.paid_at)}` : ""
                  }`
                : "None recorded"
            }
            delay={0.24}
          />
        </div>
        <motion.div
          className="mt-12 h-px origin-left bg-hair"
          initial={reduced ? false : { scaleX: 0 }}
          animate={{ scaleX: 1 }}
          transition={motionOrReduced(reduced, { ...fade, delay: 0.18 })}
        />
        <h3 className="mt-8 font-atlas-mono text-[11px] tracking-[0.16em] text-stone">
          01 Invoices
        </h3>
        <table className="mt-4 w-full border-collapse text-left">
          <thead>
            <tr className="font-atlas-mono text-[11px] tracking-[0.12em] text-stone">
              <th className="py-2 font-normal">Number</th>
              <th className="py-2 font-normal">For</th>
              <th className="py-2 font-normal">Issued</th>
              <th className="py-2 font-normal">Due</th>
              <th className="py-2 text-right font-normal">Amount</th>
              <th className="py-2 pl-4 font-normal">Status</th>
            </tr>
          </thead>
          <tbody>
            {invoices.map((row) => {
              const kind = atlasInvoiceStatus(row.status);
              const voided = kind === "void";
              const sentLabel = formatInvoiceSentAt(row.sent_at);
              const rowError =
                markError?.id === row.id ? markError.message : null;
              return (
                <tr
                  key={row.id}
                  className={voided ? "opacity-60" : undefined}
                >
                  <td
                    className={`py-3 font-atlas-mono text-[13px] text-bone ${voided ? "line-through" : ""}`}
                  >
                    {row.invoice_number}
                  </td>
                  <td
                    className={`py-3 font-atlas text-[14px] text-bone ${voided ? "line-through" : ""}`}
                  >
                    {row.notes || plan || "Charge"}
                  </td>
                  <td className="py-3 font-atlas text-[14px] text-stone">
                    {row.issued_at ? formatBillingDate(row.issued_at) : "—"}
                  </td>
                  <td className="py-3 font-atlas text-[14px] text-stone">
                    {row.due_at ? formatBillingDate(row.due_at) : "—"}
                  </td>
                  <td
                    className={`py-3 text-right font-atlas-mono text-[13px] text-bone ${voided ? "line-through" : ""}`}
                  >
                    {formatUsdListMoney(row.total_cents)}
                  </td>
                  <td className="py-3 pl-4">
                    <div className="grid justify-items-start gap-1">
                      <div className="flex flex-wrap items-center gap-3">
                        <InvoiceStatus status={row.status} />
                        {kind === "issued" ? (
                          <button
                            type="button"
                            className="border-b border-hair font-atlas-mono text-[11px] tracking-[0.12em] text-bone hover:border-gold disabled:cursor-wait disabled:opacity-50"
                            disabled={
                              (!connection && !onMarkSent) || Boolean(markingId)
                            }
                            onClick={() => void markSent(row.id)}
                          >
                            {markingId === row.id ? "Marking…" : "Mark sent"}
                          </button>
                        ) : null}
                      </div>
                      {sentLabel ? (
                        <p className="font-atlas-mono text-[11px] tracking-[0.12em] text-stone">
                          {sentLabel}
                        </p>
                      ) : null}
                      {rowError ? (
                        <p role="alert" className="font-atlas text-sm text-bone">
                          {rowError}
                        </p>
                      ) : null}
                    </div>
                  </td>
                </tr>
              );
            })}
            {!invoices.length ? (
              <tr>
                <td
                  colSpan={6}
                  className="py-6 font-atlas text-sm text-stone"
                >
                  No invoices yet.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
        <h3 className="mt-12 font-atlas-mono text-[11px] tracking-[0.16em] text-stone">
          02 Payments & receipts
        </h3>
        <table className="mt-4 w-full border-collapse text-left">
          <thead>
            <tr className="font-atlas-mono text-[11px] tracking-[0.12em] text-stone">
              <th className="py-2 font-normal">Date</th>
              <th className="py-2 font-normal">Method</th>
              <th className="py-2 font-normal">Reference</th>
              <th className="py-2 text-right font-normal">Amount</th>
              <th className="py-2 font-normal" />
            </tr>
          </thead>
          <tbody>
            {(ledger?.payments ?? []).map((row) => {
              const receipt = ledger?.receipts.find(
                (item) => item.payment_id === row.id,
              );
              return (
                <tr key={row.id}>
                  <td className="py-3 font-atlas text-[14px] text-bone">
                    {row.paid_at ? formatBillingDate(row.paid_at) : "—"}
                  </td>
                  <td className="py-3 font-atlas text-[14px] text-bone">
                    {paymentMethodLabel(row.method)}
                  </td>
                  <td className="py-3 font-atlas-mono text-[13px] text-bone">
                    {receipt?.id ? receipt.id.slice(0, 8).toUpperCase() : "—"}
                  </td>
                  <td className="py-3 text-right font-atlas-mono text-[13px] text-bone">
                    {formatUsdListMoney(row.amount_cents)}
                  </td>
                  <td className="py-3">
                    <button
                      type="button"
                      className="border-b border-hair font-atlas-mono text-[11px] tracking-[0.12em] text-bone hover:border-gold"
                      onClick={() => onOpenReceipt(row.id)}
                    >
                      RECEIPT →
                    </button>
                  </td>
                </tr>
              );
            })}
            {!ledger?.payments.length ? (
              <tr>
                <td
                  colSpan={5}
                  className="py-6 font-atlas text-sm text-stone"
                >
                  No payments yet.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function DetailPane({
  person,
  ledger,
  loading,
  error,
  connection = null,
  onNewCharge,
  onRecordPayment,
  onOpenReceipt,
  onInvoiceUpdated,
  onMarkSent,
}: {
  person: PayerPerson | null;
  ledger: PersonLedger | null;
  loading: boolean;
  error: string | null;
  connection?: Connection | null;
  onNewCharge: () => void;
  onRecordPayment: () => void;
  onOpenReceipt: (paymentId: string) => void;
  onInvoiceUpdated?: (invoice: LedgerInvoice) => void;
  onMarkSent?: (invoiceId: string) => Promise<BillingResult<LedgerInvoice>>;
}) {
  const reduced = useReducedMotion();
  return (
    <AnimatePresence mode="wait" initial={false}>
      {person ? (
        <motion.div
          key={person.id}
          className="h-full min-h-0"
          initial={reduced ? { opacity: 0 } : { x: 16, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          exit={
            reduced
              ? { opacity: 0 }
              : { x: -8, opacity: 0, transition: paneOut }
          }
          transition={reduced ? { duration: 0 } : paneIn}
        >
          <PersonDetail
            person={person}
            ledger={ledger}
            loading={loading}
            error={error}
            connection={connection}
            onNewCharge={onNewCharge}
            onRecordPayment={onRecordPayment}
            onOpenReceipt={onOpenReceipt}
            onInvoiceUpdated={onInvoiceUpdated}
            onMarkSent={onMarkSent}
          />
        </motion.div>
      ) : (
        <motion.div
          key="empty"
          className="flex h-full items-center px-8 font-atlas text-stone"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          Select a person.
        </motion.div>
      )}
    </AnimatePresence>
  );
}
