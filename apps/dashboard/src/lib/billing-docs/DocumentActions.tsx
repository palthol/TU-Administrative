import { useState } from "react";
import {
  composeInvoicePdf,
  composeReceiptPdf,
  downloadPdf,
  invoicePdfFilename,
  receiptPdfFilename,
} from "./pdf.ts";
import { HairRule, PdfIcon, PrintIcon, ShareIcon } from "./parts.tsx";
import { printBillingDocument } from "./print.ts";
import {
  buildInvoiceShareText,
  buildReceiptShareText,
  shareBillingDocument,
} from "./share.ts";
import type { Invoice, Receipt } from "./types.ts";

export function DocumentActions({
  kind,
  receipt,
  invoice,
  shareUrl,
}: {
  kind: "receipt" | "invoice";
  receipt?: Receipt;
  invoice?: Invoice;
  shareUrl?: string;
}) {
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
    const result = await shareBillingDocument({
      title,
      text,
      url: shareUrl,
    });
    setStatus(
      result === "shared"
        ? "Opened the device share sheet."
        : result === "copied"
          ? "Copied link."
          : "Unable to share or copy a link.",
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
    <div className="bd-actions print-hide">
      <HairRule />
      <button type="button" className="bd-action" onClick={() => printBillingDocument(kind)}>
        <PrintIcon />
        Print
      </button>
      <button type="button" className="bd-action" onClick={() => void onShare()}>
        <ShareIcon />
        Share
      </button>
      <button type="button" className="bd-action" onClick={() => void onPdf()}>
        <PdfIcon />
        PDF
      </button>
      <p className="bd-status" role="status">
        {status}
      </p>
    </div>
  );
}
