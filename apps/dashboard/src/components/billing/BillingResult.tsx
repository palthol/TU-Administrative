import { useEffect, useMemo, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import {
  composeInvoicePdf,
  composeReceiptPdf,
  downloadPdf,
  invoicePdfFilename,
  receiptPdfFilename,
} from "../../lib/billing-docs/pdf.ts";
import { InvoiceDocument } from "../../lib/billing-docs/InvoiceDocument.tsx";
import { ReceiptDocument } from "../../lib/billing-docs/ReceiptDocument.tsx";
import { printBillingDocument } from "../../lib/billing-docs/print.ts";
import {
  shareBillingDocument,
  buildInvoiceShareText,
  buildReceiptShareText,
} from "../../lib/billing-docs/share.ts";
import type { Invoice, Receipt } from "../../lib/billing-docs/types.ts";
import { formatBillingDate, formatBillingDateTime } from "../../lib/billing-docs/format.ts";
import { fade, motionOrReduced, riseSpring } from "./motion.ts";
import { HairRule } from "./atlas-ui.tsx";
import { atlasInvoiceStatus, invoiceStatusLabel } from "./invoice-status.ts";

function RollingInvoiceNumber({ value }: { value: string }) {
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(reduced ? value : "");

  useEffect(() => {
    if (reduced) {
      setShown(value);
      return;
    }
    const digits = value.split("");
    let tick = 0;
    const id = window.setInterval(() => {
      tick += 1;
      const settled = Math.min(Math.floor(tick / 3), digits.length);
      const next = digits
        .map((char, index) => {
          if (index < settled || !/\d/.test(char)) return char;
          return String(Math.floor(Math.random() * 10));
        })
        .join("");
      setShown(next);
      if (settled >= digits.length) window.clearInterval(id);
    }, 38);
    return () => window.clearInterval(id);
  }, [reduced, value]);

  return <span className="font-atlas-mono tracking-[0.08em] text-bone">{shown}</span>;
}

function FieldRow({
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
      className="grid min-h-12 grid-cols-[110px_1fr] items-center gap-x-4 border-b border-hair py-3.5"
      initial={reduced ? false : { y: 10, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={motionOrReduced(reduced, { ...riseSpring, delay })}
    >
      <dt className="font-atlas-mono text-[11px] uppercase tracking-[0.12em] text-stone">
        {label}
      </dt>
      <dd
        className={`font-atlas text-[15px] text-bone ${gold ? "inline-block border-b border-gold pb-[3px] font-atlas-mono tracking-[0.12em]" : ""}`}
      >
        {value}
      </dd>
    </motion.div>
  );
}

function ResultActions({
  kind,
  receipt,
  invoice,
  onDone,
}: {
  kind: "receipt" | "invoice";
  receipt?: Receipt;
  invoice?: Invoice;
  onDone: () => void;
}) {
  const reduced = useReducedMotion();
  const [status, setStatus] = useState("");

  async function onShare() {
    const title =
      kind === "receipt"
        ? "Temple Underground receipt"
        : "Temple Underground invoice";
    const text =
      kind === "receipt" && receipt
        ? buildReceiptShareText(receipt)
        : invoice
          ? buildInvoiceShareText(invoice)
          : title;
    const result = await shareBillingDocument({ title, text });
    setStatus(
      result === "shared"
        ? "Opened the device share sheet."
        : result === "copied"
          ? "Copied to the clipboard."
          : "Unable to share or copy.",
    );
  }

  async function onPdf() {
    try {
      if (kind === "receipt" && receipt) {
        const { bytes } = await composeReceiptPdf(receipt);
        downloadPdf(bytes, receiptPdfFilename(receipt));
        setStatus("Downloaded PDF.");
        return;
      }
      if (invoice) {
        const { bytes } = await composeInvoicePdf(invoice);
        downloadPdf(bytes, invoicePdfFilename(invoice));
        setStatus("Downloaded PDF.");
      }
    } catch {
      setStatus("Unable to build the PDF.");
    }
  }

  return (
    <motion.div
      className="mt-auto"
      initial={reduced ? false : { y: 24, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={motionOrReduced(reduced, { ...riseSpring, delay: reduced ? 0 : 0.72 })}
    >
      <HairRule crosshairs />
      <div className="grid grid-cols-3">
        <button
          type="button"
          className="atlas-action border-0 text-bone"
          onClick={() => printBillingDocument(kind)}
        >
          Print
        </button>
        <button
          type="button"
          className="atlas-action border-0 text-bone"
          onClick={() => void onShare()}
        >
          Share
        </button>
        <button
          type="button"
          className="atlas-action border-0 text-bone"
          onClick={() => void onPdf()}
        >
          PDF
        </button>
      </div>
      <button
        type="button"
        className="atlas-action w-full border-t border-hair text-bone"
        onClick={onDone}
      >
        Done
      </button>
      {status ? (
        <p className="px-5 pb-3 font-atlas text-sm text-stone" role="status">
          {status}
        </p>
      ) : null}
    </motion.div>
  );
}

export function BillingResult({
  kind,
  person,
  plan,
  methodLabel,
  receivedBy,
  issued,
  due,
  status,
  reference,
  receipt,
  invoice,
  onDone,
}: {
  kind: "receipt" | "invoice";
  person: string;
  plan: string;
  methodLabel?: string;
  receivedBy?: string;
  issued?: string;
  due?: string;
  status?: string;
  reference: string;
  receipt?: Receipt;
  invoice?: Invoice;
  onDone: () => void;
}) {
  const reduced = useReducedMotion();
  const dateLine = useMemo(() => {
    if (kind === "receipt" && receipt) {
      return formatBillingDateTime(receipt.payment.paid_at);
    }
    if (invoice) return formatBillingDate(invoice.issued_at);
    return issued ?? "";
  }, [kind, receipt, invoice, issued]);
  const invoiceStatus =
    status ?? invoiceStatusLabel(invoice?.status ?? "issued");
  const statusGold =
    atlasInvoiceStatus(invoice?.status ?? status ?? "issued") === "sent";

  const fields =
    kind === "receipt"
      ? [
          { label: "Person", value: person },
          { label: "Plan", value: plan },
          { label: "Payment", value: methodLabel ?? "" },
          { label: "Received by", value: receivedBy ?? "" },
        ]
      : [
          { label: "Person", value: person },
          { label: "Plan", value: plan },
          { label: "Issued", value: issued ?? dateLine },
          { label: "Due", value: due ?? "" },
          { label: "Status", value: invoiceStatus, gold: statusGold },
        ];

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex min-h-0 flex-1 flex-col px-6 pt-2">
        <motion.p
          className="font-atlas text-sm text-stone"
          initial={reduced ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={motionOrReduced(reduced, { ...fade, delay: 0.3 })}
        >
          {dateLine}
        </motion.p>
        <motion.div
          className="my-4 h-px origin-left bg-gold"
          initial={reduced ? false : { scaleX: 0 }}
          animate={{ scaleX: 1 }}
          transition={
            reduced ? { duration: 0 } : { duration: 0.7, delay: 0.18, ease: [0.16, 1, 0.3, 1] }
          }
          aria-hidden="true"
        />
        <dl>
          {fields.map((field, index) => (
            <FieldRow
              key={field.label}
              label={field.label}
              value={field.value}
              gold={Boolean("gold" in field && field.gold)}
              delay={reduced ? 0 : 0.42 + index * 0.055}
            />
          ))}
        </dl>
        <motion.p
          className="relative mt-6 inline-block font-atlas-mono text-sm tracking-[0.08em] text-bone"
          initial={reduced ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={motionOrReduced(reduced, { ...fade, delay: 0.64 })}
        >
          {kind === "invoice" ? (
            <RollingInvoiceNumber value={reference} />
          ) : (
            reference
          )}
          <motion.span
            className="absolute inset-x-0 -bottom-1 h-px origin-left bg-gold"
            initial={reduced ? false : { scaleX: 0 }}
            animate={{ scaleX: 1 }}
            transition={
              reduced ? { duration: 0 } : { duration: 0.5, delay: 0.79, ease: [0.16, 1, 0.3, 1] }
            }
            aria-hidden="true"
          />
        </motion.p>
      </div>
      <ResultActions
        kind={kind}
        receipt={receipt}
        invoice={invoice}
        onDone={onDone}
      />
      <div className="sr-only">
        {kind === "receipt" && receipt ? (
          <ReceiptDocument receipt={receipt} view="print" showChrome={false} />
        ) : null}
        {kind === "invoice" && invoice ? (
          <InvoiceDocument invoice={invoice} view="print" showChrome={false} />
        ) : null}
      </div>
    </div>
  );
}
