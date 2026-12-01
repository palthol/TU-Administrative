import { useEffect, useMemo, useState } from "react";
import {
  InvoiceDocument,
  ReceiptDocument,
  SAMPLE_INVOICE,
  SAMPLE_INVOICE_SHARE_URL,
  SAMPLE_RECEIPT,
  SAMPLE_RECEIPT_SHARE_URL,
  buildBillingMailtoHref,
  buildInvoiceEmailSubject,
  buildInvoiceShareText,
  buildReceiptEmailSubject,
  buildReceiptShareText,
} from "@/lib/billing-docs";

type DocKind = "receipt" | "invoice" | "both";
type ViewKind = "screen" | "print";

function fromLocation(): { doc: DocKind; view: ViewKind } {
  const hash = globalThis.location?.hash.replace(/^#/, "") ?? "";
  const view: ViewKind = hash.endsWith("-print") || hash === "print" ? "print" : "screen";
  if (hash.startsWith("invoice")) return { doc: "invoice", view };
  if (hash.startsWith("receipt")) return { doc: "receipt", view };
  return { doc: "both", view };
}

export default function BillingDocsPreview() {
  const initial = fromLocation();
  const [doc, setDoc] = useState<DocKind>(initial.doc);
  const [view, setView] = useState<ViewKind>(initial.view);

  useEffect(() => {
    const onHash = () => {
      const next = fromLocation();
      setDoc(next.doc);
      setView(next.view);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const receiptMailto = useMemo(
    () =>
      buildBillingMailtoHref({
        to: SAMPLE_RECEIPT.payer_email,
        subject: buildReceiptEmailSubject(SAMPLE_RECEIPT.payer_name),
        body: buildReceiptShareText(SAMPLE_RECEIPT),
      }),
    [],
  );
  const invoiceMailto = useMemo(
    () =>
      buildBillingMailtoHref({
        to: SAMPLE_INVOICE.bill_to.email,
        subject: buildInvoiceEmailSubject(
          SAMPLE_INVOICE.invoice_number,
          SAMPLE_INVOICE.bill_to.name,
        ),
        body: buildInvoiceShareText(SAMPLE_INVOICE),
      }),
    [],
  );

  function choose(nextDoc: DocKind, nextView: ViewKind) {
    setDoc(nextDoc);
    setView(nextView);
    const hash =
      nextDoc === "both"
        ? nextView === "print"
          ? "print"
          : ""
        : `${nextDoc}${nextView === "print" ? "-print" : ""}`;
    if (globalThis.history?.replaceState) {
      const url = `${globalThis.location.pathname}${globalThis.location.search}${hash ? `#${hash}` : ""}`;
      globalThis.history.replaceState(null, "", url);
    }
  }

  const mailto = doc === "invoice" ? invoiceMailto : receiptMailto;

  return (
    <div className="bd-preview" data-view={view}>
      <header className="bd-preview-bar">
        <div>
          <p className="bd-preview-kicker">Dashboard · billing documents</p>
          <h1 className="bd-preview-title">Receipt and invoice preview</h1>
          <p className="bd-preview-note">
            Sample data only (Alex Rivera / Singh). No ledger API. Print is a
            letter page; PDF download uses pdf-lib.
          </p>
        </div>
        <div className="bd-preview-controls">
          <button
            type="button"
            className="bd-toggle"
            aria-pressed={doc === "receipt"}
            onClick={() => choose("receipt", view)}
          >
            Receipt
          </button>
          <button
            type="button"
            className="bd-toggle"
            aria-pressed={doc === "invoice"}
            onClick={() => choose("invoice", view)}
          >
            Invoice
          </button>
          <button
            type="button"
            className="bd-toggle"
            aria-pressed={doc === "both"}
            onClick={() => choose("both", view)}
          >
            Both
          </button>
          <button
            type="button"
            className="bd-toggle"
            aria-pressed={view === "screen"}
            onClick={() => choose(doc, "screen")}
          >
            Screen
          </button>
          <button
            type="button"
            className="bd-toggle"
            aria-pressed={view === "print"}
            onClick={() => choose(doc, "print")}
          >
            Print view
          </button>
          <a className="bd-preview-email" href={mailto}>
            Email draft
          </a>
        </div>
      </header>
      <div className="bd-gallery" data-layout={doc === "both" ? "both" : "single"}>
        {doc !== "invoice" ? (
          <ReceiptDocument
            receipt={SAMPLE_RECEIPT}
            view={view}
            shareUrl={SAMPLE_RECEIPT_SHARE_URL}
          />
        ) : null}
        {doc !== "receipt" ? (
          <InvoiceDocument
            invoice={SAMPLE_INVOICE}
            view={view}
            shareUrl={SAMPLE_INVOICE_SHARE_URL}
          />
        ) : null}
      </div>
    </div>
  );
}
