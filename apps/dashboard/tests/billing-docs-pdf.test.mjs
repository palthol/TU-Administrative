import assert from "node:assert/strict";
import test from "node:test";
import { PDFDocument } from "pdf-lib";
import {
  PAGE_HEIGHT,
  PAGE_WIDTH,
  billingPdfFilename,
  billingPdfText,
  composeInvoicePdf,
  composeReceiptPdf,
} from "../src/lib/billing-docs/pdf.ts";
import { SAMPLE_INVOICE, SAMPLE_RECEIPT } from "../src/lib/billing-docs/sample.ts";

const MARGIN = 54;

function assertInsidePage(placement) {
  for (const run of placement.texts) {
    assert.ok(run.page >= 0 && run.page < placement.pageCount, run.text);
    assert.ok(run.x >= MARGIN - 0.5, `${run.text} x=${run.x}`);
    assert.ok(run.x + run.width <= PAGE_WIDTH - MARGIN + 0.5, `${run.text} right edge`);
    assert.ok(run.y >= MARGIN - 8, `${run.text} y=${run.y}`);
    assert.ok(run.y + run.height <= PAGE_HEIGHT - MARGIN + 8, `${run.text} top`);
    assert.equal(run.color === "ink" || run.color === "mute", true);
  }
}

test("receipt PDF is a single black-on-white page with charges and balance", async () => {
  const { bytes, placement } = await composeReceiptPdf(SAMPLE_RECEIPT);
  assert.equal(String.fromCharCode(...bytes.slice(0, 5)), "%PDF-");
  const reloaded = await PDFDocument.load(bytes);
  assert.equal(reloaded.getPageCount(), 1);
  assert.equal(placement.pageCount, 1);
  assert.match(placement.title, /Temple Underground receipt TU-7F3K9Q2M/);
  const text = billingPdfText(placement);
  assert.match(text, /TEMPLE UNDERGROUND/);
  assert.match(text, /Receipt/);
  assert.match(text, /\$125\.50/);
  assert.match(text, /Alex Rivera/);
  assert.match(text, /Cash/);
  assert.match(text, /Singh/);
  assert.match(text, /Basic Group Plan/);
  assert.match(text, /December/);
  assert.match(text, /Balance remaining/i);
  assert.match(text, /TU-7F3K9Q2M/);
  assert.equal(text.includes(SAMPLE_RECEIPT.receipt_id), false);
  assert.equal(text.includes(SAMPLE_RECEIPT.payment.payment_id), false);
  assert.equal(
    placement.texts.every((run) => run.color === "ink" || run.color === "mute"),
    true,
  );
  assertInsidePage(placement);
  assert.equal(billingPdfFilename("receipt", "TU-7F3K9Q2M"), "TU-7F3K9Q2M.pdf");
});

test("invoice PDF numbers the page and includes line items plus balance due", async () => {
  const { bytes, placement } = await composeInvoicePdf(SAMPLE_INVOICE);
  assert.equal(String.fromCharCode(...bytes.slice(0, 5)), "%PDF-");
  const reloaded = await PDFDocument.load(bytes);
  assert.equal(reloaded.getPageCount(), 1);
  const text = billingPdfText(placement);
  assert.match(text, /INV-0056/);
  assert.match(text, /Bill to/);
  assert.match(text, /Alex Rivera/);
  assert.match(text, /Dec 1, 2026/);
  assert.match(text, /Dec 15, 2026/);
  assert.match(text, /Basic Group Plan/);
  assert.match(text, /\$125\.50/);
  assert.match(text, /Amount paid/i);
  assert.match(text, /Balance due/i);
  assert.match(text, /SENT/);
  assert.equal(text.includes(SAMPLE_INVOICE.invoice_id), false);
  assertInsidePage(placement);
  assert.equal(billingPdfFilename("invoice", "INV-0056"), "INV-0056.pdf");
});

test("a long invoice paginates instead of clipping line items", async () => {
  const invoice = {
    ...SAMPLE_INVOICE,
    invoice_number: "INV-0099",
    line_items: Array.from({ length: 28 }, (_, index) => ({
      charge_id: `chg_sample_${index}`,
      description: `Sample class pack line ${index + 1} — obviously fake`,
      quantity: 1,
      unit_amount_cents: 1000,
      amount_cents: 1000,
    })),
    subtotal_cents: 28000,
    total_cents: 28000,
    amount_paid_cents: 5000,
    balance_due_cents: 23000,
  };
  const { bytes, placement } = await composeInvoicePdf(invoice);
  const reloaded = await PDFDocument.load(bytes);
  assert.ok(placement.pageCount >= 2);
  assert.equal(reloaded.getPageCount(), placement.pageCount);
  const text = billingPdfText(placement);
  assert.match(text, /Sample class pack line 1/);
  assert.match(text, /Sample class pack line 28/);
  assert.match(text, /INV-0099/);
  assert.match(text, /\$230\.00/);
  assertInsidePage(placement);
});
