import assert from "node:assert/strict";
import test from "node:test";
import {
  buildInvoiceViewModel,
  buildReceiptViewModel,
  containsDatabaseId,
  formatBillingDate,
  formatBillingDateTime,
  formatInvoiceNumber,
  formatReceiptCode,
  formatUsdFromCents,
  paymentMethodLabel,
  splitUsd,
  visibleInvoiceText,
  visibleReceiptText,
} from "../src/lib/billing-docs/format.ts";
import {
  BILLING_PRINT_ATTR,
  printBillingDocument,
} from "../src/lib/billing-docs/print.ts";
import { SAMPLE_INVOICE, SAMPLE_RECEIPT } from "../src/lib/billing-docs/sample.ts";
import {
  buildBillingMailtoHref,
  buildInvoiceEmailSubject,
  buildInvoiceShareText,
  buildReceiptEmailSubject,
  buildReceiptShareText,
  shareBillingDocument,
} from "../src/lib/billing-docs/share.ts";

const DATE_LINE = "Dec 1, 2026 · 9:14 AM ET";

test("formats cents as USD without guessing missing values", () => {
  assert.equal(formatUsdFromCents(12550), "$125.50");
  assert.equal(formatUsdFromCents(0), "$0.00");
  assert.equal(formatUsdFromCents(100000), "$1,000.00");
  assert.deepEqual(splitUsd("$125.50"), {
    currencySymbol: "$",
    amountDigits: "125.50",
  });
});

test("receipt codes stay gym-prefixed and eight characters", () => {
  assert.equal(formatReceiptCode("TU-7F3K9Q2M"), "TU-7F3K9Q2M");
  assert.equal(formatReceiptCode("tu-7f3k9q2m"), "TU-7F3K9Q2M");
  assert.equal(
    formatReceiptCode("a1b2c3d4-e5f6-4789-8abc-def012345678"),
    "TU-A1B2C3D4",
  );
  assert.equal(formatReceiptCode("TU-7F3K9Q2M").startsWith("TU-"), true);
});

test("invoice numbers pad to INV-00xx", () => {
  assert.equal(formatInvoiceNumber(56), "INV-0056");
  assert.equal(formatInvoiceNumber("INV-56"), "INV-0056");
  assert.equal(formatInvoiceNumber("inv-0056"), "INV-0056");
  assert.equal(formatInvoiceNumber("1256"), "INV-1256");
});

test("datetimes are America/New_York with an ET suffix", () => {
  assert.equal(formatBillingDateTime("2026-12-01T14:14:00.000Z"), DATE_LINE);
  assert.equal(formatBillingDate("2026-12-15"), "Dec 15, 2026");
  assert.equal(formatBillingDateTime("2026-12-01T14:14:00.000Z").includes("EST"), false);
  assert.equal(formatBillingDateTime("2026-12-01T14:14:00.000Z").includes("EDT"), false);
});

test("Cash App is two words", () => {
  assert.equal(paymentMethodLabel("cashapp"), "Cash App");
  assert.equal(paymentMethodLabel("cash"), "Cash");
});

test("receipt view lists payer, method, charges paid, and remaining balance", () => {
  const model = buildReceiptViewModel(SAMPLE_RECEIPT);
  assert.equal(model.gymName, "Temple Underground");
  assert.equal(model.kicker, "Temple Underground · Receipt");
  assert.equal(model.amount, "$125.50");
  assert.equal(model.dateLine, DATE_LINE);
  assert.deepEqual(
    model.rows.map((row) => row.label),
    ["Person", "Plan", "Payment", "Received by"],
  );
  assert.equal(model.rows.find((row) => row.label === "Person")?.value, "Alex Rivera");
  assert.equal(model.rows.find((row) => row.label === "Payment")?.value, "Cash");
  assert.deepEqual(model.appliedTo, [
    { description: "Basic Group Plan — December", amount: "$125.50" },
  ]);
  assert.equal(model.balanceRemaining, "$0.00");
  assert.equal(model.balancePositive, false);
  assert.equal(model.receiptCode, "TU-7F3K9Q2M");
  const text = visibleReceiptText(model);
  assert.equal(
    containsDatabaseId(
      text,
      SAMPLE_RECEIPT.receipt_id,
      SAMPLE_RECEIPT.payment.payment_id,
      SAMPLE_RECEIPT.payment.account_id,
      SAMPLE_RECEIPT.payment.allocations[0].charge_id,
    ),
    false,
  );
});

test("invoice view is numbered with issue, due, bill-to, paid, and balance due", () => {
  const model = buildInvoiceViewModel(SAMPLE_INVOICE);
  assert.equal(model.invoiceNumber, "INV-0056");
  assert.equal(model.kicker, "Temple Underground · Invoice");
  assert.equal(model.billToName, "Alex Rivera");
  assert.equal(model.issued, "Dec 1, 2026");
  assert.equal(model.due, "Dec 15, 2026");
  assert.equal(model.statusLabel, "SENT");
  assert.equal(model.rows.find((row) => row.label === "Status")?.gold, true);
  assert.equal(model.lineItems[0]?.description, "Basic Group Plan — December");
  assert.equal(model.total, "$125.50");
  assert.equal(model.amountPaid, "$0.00");
  assert.equal(model.balanceDue, "$125.50");
  assert.equal(model.balancePositive, true);
  const text = visibleInvoiceText(model);
  assert.equal(
    containsDatabaseId(text, SAMPLE_INVOICE.invoice_id, SAMPLE_INVOICE.line_items[0].charge_id),
    false,
  );
  const issuedModel = buildInvoiceViewModel({
    ...SAMPLE_INVOICE,
    status: "issued",
  });
  assert.equal(issuedModel.statusLabel, "ISSUED");
  assert.equal(issuedModel.rows.find((row) => row.label === "Status")?.gold, false);
});

test("share copy is friendly and omits ledger ids", () => {
  const receiptText = buildReceiptShareText(SAMPLE_RECEIPT);
  assert.match(receiptText, /Temple Underground receipt/);
  assert.match(receiptText, /Alex Rivera/);
  assert.match(receiptText, /Amount received: \$125\.50/);
  assert.match(receiptText, /Applied to: Basic Group Plan — December \(\$125\.50\)/);
  assert.match(receiptText, /TU-7F3K9Q2M/);
  assert.equal(receiptText.includes(SAMPLE_RECEIPT.receipt_id), false);
  assert.equal(receiptText.includes(SAMPLE_RECEIPT.payment.payment_id), false);

  const invoiceText = buildInvoiceShareText(SAMPLE_INVOICE);
  assert.match(invoiceText, /invoice INV-0056/);
  assert.match(invoiceText, /Balance due: \$125\.50/);
  assert.equal(invoiceText.includes(SAMPLE_INVOICE.invoice_id), false);
});

test("mailto helper prefills subject, body, and address", () => {
  const subject = buildReceiptEmailSubject("Alex Rivera");
  const body = buildReceiptShareText(SAMPLE_RECEIPT);
  const href = buildBillingMailtoHref({
    to: "alex.rivera@example.invalid",
    subject,
    body,
  });
  assert.equal(subject, "Temple Underground receipt — Alex Rivera");
  assert.equal(href.startsWith("mailto:alex.rivera@example.invalid?"), true);
  const query = new URL(href).searchParams;
  assert.equal(query.get("subject"), subject);
  assert.equal(query.get("body"), body);
  assert.equal(
    buildInvoiceEmailSubject("INV-0056", "Alex Rivera"),
    "Temple Underground invoice INV-0056 — Alex Rivera",
  );
  assert.equal(
    buildBillingMailtoHref({ to: "  ", subject: "Invoice", body: "body" }).startsWith(
      "mailto:?",
    ),
    true,
  );
});

test("print helper records the document kind and calls print", () => {
  const setAttribute = (name, value) => {
    setAttribute.calls.push([name, value]);
  };
  setAttribute.calls = [];
  const printFn = () => {
    printFn.called = true;
  };
  printFn.called = false;
  const previousDocument = globalThis.document;
  globalThis.document = { documentElement: { setAttribute } };
  printBillingDocument("receipt", printFn);
  assert.deepEqual(setAttribute.calls[0], [BILLING_PRINT_ATTR, "receipt"]);
  assert.equal(printFn.called, true);
  globalThis.document = previousDocument;
});

test("share uses the Web Share API and falls back to copying the link", async () => {
  const shared = [];
  assert.equal(
    await shareBillingDocument(
      {
        title: "Receipt",
        text: "body",
        url: "http://localhost:5174/dev/billing-docs#receipt",
      },
      {
        share: async (payload) => {
          shared.push(payload);
        },
        writeText: async () => {
          assert.fail("should not copy when share works");
        },
      },
    ),
    "shared",
  );
  assert.equal(shared[0].url, "http://localhost:5174/dev/billing-docs#receipt");

  let clipboard = "";
  assert.equal(
    await shareBillingDocument(
      {
        title: "Invoice",
        text: "body",
        url: "http://localhost:5174/dev/billing-docs#invoice",
      },
      {
        writeText: async (value) => {
          clipboard = value;
        },
      },
    ),
    "copied",
  );
  assert.equal(clipboard, "http://localhost:5174/dev/billing-docs#invoice");
});
