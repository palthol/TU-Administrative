import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import {
  amountFontSize,
  amountGlyphs,
  applyAmountKey,
  applyAmountSubmit,
  eventToAmountKey,
  parseAmountCents,
} from "../src/components/billing/amount-input.ts";
import {
  atlasInvoiceStatus,
  formatInvoiceSentAt,
  invoiceStatusLabel,
  isOpenAtlasInvoice,
} from "../src/components/billing/invoice-status.ts";
import {
  buildInvoiceDocument,
  choosePath,
  defaultChargeDueAt,
  finalizeAmountRaw,
  ledgerMethodFor,
  paymentBlockMessage,
  paymentNotesFor,
  paymentRecordGate,
  stepAfterWho,
} from "../src/components/billing/flow-logic.ts";
import {
  applyLedgerInvoiceUpdate,
  createChargeBody,
  createInvoiceBody,
  invoiceMarkSentPath,
  markInvoiceSent,
  parseLedgerInvoice,
  parseLedgerPersonRow,
  parsePersonLedger,
  payerFromLedgerRow,
  recordPaymentBody,
} from "../src/lib/billing-ledger.ts";
import {
  BILLING_ACCOUNT_PLACEHOLDER_REASON,
  createPayerAccount,
  payerAccountRequest,
  withCreatedAccount,
} from "../src/components/billing/create-payer-account.ts";
import {
  emptyPayerMessage,
  formatOwedList,
  hasBillingAccount,
  highlightName,
  householdAccountName,
  matchesPayerQuery,
  payerDisplayName,
  payerInitials,
  rankPayers,
} from "../src/components/billing/payer-search.ts";
import {
  SAMPLE_PAYERS,
  SAMPLE_RECENT_PAYER_IDS,
  sampleBillingSubmitters,
  sampleLedgerFor,
  sampleMarkInvoiceSent,
} from "../src/components/billing/sample-payers.ts";

const connection = { apiBase: "http://localhost:3001", adminKey: "test-key" };

function jsonResponse(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

async function withFetch(impl, run) {
  const original = globalThis.fetch;
  globalThis.fetch = impl;
  try {
    await run();
  } finally {
    globalThis.fetch = original;
  }
}

test("amount keypad accepts digits, a leading decimal, and at most two fraction digits", () => {
  assert.deepEqual(applyAmountKey("", "5"), { ok: true, raw: "5" });
  assert.deepEqual(applyAmountKey("", "."), { ok: true, raw: "0." });
  assert.deepEqual(applyAmountKey("0", "7"), { ok: true, raw: "7" });
  assert.deepEqual(applyAmountKey("0", "0"), { ok: true, raw: "0" });
  assert.deepEqual(applyAmountKey("12", "."), { ok: true, raw: "12." });
  assert.deepEqual(applyAmountKey("12.", "5"), { ok: true, raw: "12.5" });
  assert.deepEqual(applyAmountKey("12.5", "0"), { ok: true, raw: "12.50" });
  assert.equal(applyAmountKey("12.50", "1").ok, false);
  assert.equal(applyAmountKey("12.50", "1").reason, "extra_fraction");
  assert.equal(applyAmountKey("12.50", ".").reason, "second_dot");
});

test("amount keypad caps integer digits at five and shakes empty backspace", () => {
  assert.deepEqual(applyAmountKey("12345", "6"), {
    ok: false,
    reason: "too_many_integer",
    raw: "12345",
  });
  assert.deepEqual(applyAmountKey("12345", "backspace"), {
    ok: true,
    raw: "1234",
  });
  assert.deepEqual(applyAmountKey("", "backspace"), {
    ok: false,
    reason: "empty_backspace",
    raw: "",
  });
  assert.deepEqual(applyAmountKey("12.5", "clear"), { ok: true, raw: "" });
});

test("owed and record reject a zero amount", () => {
  assert.equal(applyAmountSubmit("").reason, "zero_submit");
  assert.equal(applyAmountSubmit("0").reason, "zero_submit");
  assert.equal(applyAmountSubmit("0.00").reason, "zero_submit");
  assert.deepEqual(applyAmountSubmit("125.50"), { ok: true, raw: "125.50" });
});

test("amount cents, commas, glyph keys, and display size follow the spec", () => {
  assert.equal(parseAmountCents(""), 0);
  assert.equal(parseAmountCents("125.50"), 12550);
  assert.equal(parseAmountCents("125."), 12500);
  assert.equal(parseAmountCents("1.5"), 150);
  const glyphs = amountGlyphs("1250.50");
  assert.deepEqual(
    glyphs.map((glyph) => `${glyph.key}:${glyph.char}`),
    ["d3:1", "c3:,", "d2:2", "d1:5", "d0:0", "dot:.", "f0:5", "f1:0"],
  );
  assert.equal(amountFontSize("125.50"), 112);
  assert.equal(amountFontSize("1250"), 92);
  assert.equal(amountFontSize("12500"), 78);
  assert.equal(amountFontSize("125.50", "who"), 48);
  assert.equal(amountFontSize("125.50", "result"), 64);
  assert.equal(eventToAmountKey({ key: "Backspace" }), "backspace");
  assert.equal(eventToAmountKey({ key: "," }), ".");
});

test("payer search matches name substrings or exact initials and ranks recent first", () => {
  const alex = SAMPLE_PAYERS.find((row) => row.firstName === "Alex");
  const priya = SAMPLE_PAYERS.find((row) => row.firstName === "Priya");
  const elena = SAMPLE_PAYERS.find((row) => row.firstName === "Elena");
  assert.equal(payerDisplayName(alex), "Alex Rivera");
  assert.equal(payerInitials(alex), "AR");
  assert.equal(matchesPayerQuery(alex, "ri"), true);
  assert.equal(matchesPayerQuery(priya, "ri"), true);
  assert.equal(matchesPayerQuery(elena, "ri"), false);
  assert.equal(matchesPayerQuery(alex, "ar"), true);
  assert.equal(matchesPayerQuery(priya, "pn"), true);
  assert.equal(matchesPayerQuery(alex, "pn"), false);

  const ranked = rankPayers(SAMPLE_PAYERS, "", SAMPLE_RECENT_PAYER_IDS);
  assert.deepEqual(
    ranked.slice(0, 2).map((row) => row.firstName),
    ["Elena", "Alex"],
  );

  const filtered = rankPayers(SAMPLE_PAYERS, "ri", SAMPLE_RECENT_PAYER_IDS);
  assert.deepEqual(
    filtered.map((row) => row.firstName),
    ["Alex", "Priya"],
  );
});

test("name highlight, owed formatting, and empty copy match the who-paid step", () => {
  assert.deepEqual(highlightName("Alex Rivera", "ri"), [
    { text: "Alex ", match: false },
    { text: "Ri", match: true },
    { text: "vera", match: false },
  ]);
  assert.deepEqual(highlightName("Priya Natarajan", "ri"), [
    { text: "P", match: false },
    { text: "ri", match: true },
    { text: "ya Natarajan", match: false },
  ]);
  assert.equal(formatOwedList(0), null);
  assert.equal(formatOwedList(8500), "85.00");
  assert.equal(emptyPayerMessage("el"), "No one matches “el”.");
});

test("people without a billing account expose create-account and a household name", () => {
  const jordan = SAMPLE_PAYERS.find((row) => row.firstName === "Jordan");
  assert.equal(hasBillingAccount(jordan), false);
  assert.equal(householdAccountName(jordan), "Blake household");
  const request = payerAccountRequest(jordan);
  assert.deepEqual(request, {
    first_name: "Jordan",
    last_name: "Blake",
    placeholder_reason: BILLING_ACCOUNT_PLACEHOLDER_REASON,
    account_name: "Blake household",
  });
});

test("createPayerAccount reuses Enrollment placeholder POST with account_name", async () => {
  const jordan = SAMPLE_PAYERS.find((row) => row.firstName === "Jordan");
  await withFetch(async (url, init) => {
    assert.equal(
      String(url),
      "http://localhost:3001/api/admin/participants/placeholders",
    );
    assert.equal(init.method, "POST");
    assert.equal(init.credentials, "include");
    assert.deepEqual(JSON.parse(init.body), {
      first_name: "Jordan",
      last_name: "Blake",
      placeholder_reason: BILLING_ACCOUNT_PLACEHOLDER_REASON,
      account_name: "Blake household",
    });
    return jsonResponse(201, {
      ok: true,
      participant: {
        id: jordan.id,
        first_name: "Jordan",
        last_name: "Blake",
        is_placeholder: true,
        placeholder_reason: BILLING_ACCOUNT_PLACEHOLDER_REASON,
        dob_is_placeholder: false,
      },
      account_id: "acct-blake-new",
      subscription: null,
    });
  }, async () => {
    const result = await createPayerAccount(connection, jordan);
    assert.equal(result.kind, "ok");
    assert.deepEqual(result.value, {
      accountId: "acct-blake-new",
      accountName: "Blake household",
    });
    assert.equal(
      withCreatedAccount(jordan, result.value).accountId,
      "acct-blake-new",
    );
  });
});

test("record vs owed chooses the payment or charge path", () => {
  assert.equal(choosePath("record"), "pay");
  assert.equal(choosePath("owed"), "charge");
  assert.equal(stepAfterWho("pay"), "method");
  assert.equal(stepAfterWho("charge"), "result");
});

test("leaving the amount step pads two decimal places so .00 can pop in", () => {
  assert.equal(finalizeAmountRaw("125"), "125.00");
  assert.equal(finalizeAmountRaw("125.5"), "125.50");
  assert.equal(finalizeAmountRaw("125.50"), "125.50");
  assert.equal(finalizeAmountRaw("0."), "0.00");
});

test("payments with nothing owed or an overpay are blocked before POST", () => {
  assert.deepEqual(paymentRecordGate(12550, 0), {
    ok: false,
    reason: "nothing_owed",
  });
  assert.deepEqual(paymentRecordGate(12550, 8500), {
    ok: false,
    reason: "overpayment",
  });
  assert.deepEqual(paymentRecordGate(0, 8500), {
    ok: false,
    reason: "zero_amount",
  });
  assert.deepEqual(paymentRecordGate(8500, 8500), { ok: true });
  assert.deepEqual(paymentRecordGate(4000, 8500), { ok: true });
  assert.match(paymentBlockMessage("nothing_owed"), /Nothing is owed/);
  assert.match(paymentBlockMessage("overpayment"), /more than the balance/);
});

test("charge due date defaults to 14 days and ledger methods map the six UI rows", () => {
  assert.equal(defaultChargeDueAt("2026-12-01"), "2026-12-15");
  assert.equal(ledgerMethodFor("cash"), "cash");
  assert.equal(ledgerMethodFor("card"), "card");
  assert.equal(ledgerMethodFor("venmo"), "other");
  assert.equal(ledgerMethodFor("zelle"), "other");
  assert.equal(ledgerMethodFor("cashapp"), "other");
  assert.equal(ledgerMethodFor("other"), "other");
  assert.equal(paymentNotesFor("venmo"), "Venmo");
  assert.equal(paymentNotesFor("other", "Walk-in"), "Walk-in");
});

test("ledger payment and charge bodies match TU-api #75", () => {
  const payment = recordPaymentBody({
    personId: "11111111-1111-4111-8111-111111111111",
    accountId: "acct-elena",
    amountCents: 12550,
    methodId: "venmo",
    issuedBy: "Singh",
    otherNote: "",
    idempotencyKey: "idem-1",
  });
  assert.equal(payment.method, "other");
  assert.equal(payment.notes, "Venmo");
  assert.equal(payment.amount_cents, 12550);
  assert.equal(payment.person_id, "11111111-1111-4111-8111-111111111111");
  const charge = createChargeBody({
    personId: "11111111-1111-4111-8111-111111111111",
    amountCents: 4500,
    description: "Manual charge",
    dueAt: "2026-12-15",
  });
  assert.equal(charge.due_at, "2026-12-15");
  assert.equal(charge.description, "Manual charge");
  const invoice = createInvoiceBody({
    personId: "11111111-1111-4111-8111-111111111111",
    dueAt: "2026-12-15",
    chargeIds: ["chg-1"],
  });
  assert.deepEqual(invoice.charge_ids, ["chg-1"]);
});

test("billing people rows split invented names and keep integer-cent balances", () => {
  const row = parseLedgerPersonRow({
    person_id: "payer-elena",
    participant_id: "payer-elena",
    full_name: "Elena Vasquez",
    email: "elena.vasquez@example.invalid",
    balance_owed_cents: 15000,
    account_id: "acct-elena",
  });
  const person = payerFromLedgerRow(row);
  assert.equal(person.firstName, "Elena");
  assert.equal(person.lastName, "Vasquez");
  assert.equal(person.balanceOwedCents, 15000);
});

test("preview submitter blocks a payment when Priya owes less than the amount", async () => {
  const priya = SAMPLE_PAYERS.find((row) => row.firstName === "Priya");
  const balances = new Map([[priya.id, priya.balanceOwedCents]]);
  const api = sampleBillingSubmitters(balances);
  const blocked = await api.recordPayment({
    person: priya,
    amountCents: 12550,
    methodId: "cash",
    otherNote: "",
  });
  assert.equal(blocked.kind, "blocked");
  const alex = SAMPLE_PAYERS.find((row) => row.firstName === "Alex");
  const nothing = await api.recordPayment({
    person: alex,
    amountCents: 12550,
    methodId: "cash",
    otherNote: "",
  });
  assert.equal(nothing.kind, "blocked");
  const paid = await api.recordPayment({
    person: priya,
    amountCents: 8500,
    methodId: "cash",
    otherNote: "",
  });
  assert.equal(paid.kind, "ok");
  assert.equal(paid.value.receipt.receipt_id.startsWith("rcpt-sample"), true);
});

test("sample payers are invented names only", () => {
  for (const person of SAMPLE_PAYERS) {
    assert.match(person.id, /^payer-/);
    assert.equal(typeof person.firstName, "string");
    assert.ok(person.firstName.length > 1);
  }
});

test("preview route is registered and billing components live under src/components/billing", () => {
  const dir = dirname(fileURLToPath(import.meta.url));
  const main = readFileSync(join(dir, "../src/main.tsx"), "utf8");
  assert.match(main, /path="\/preview\/billing"/);
  assert.match(main, /BillingPreviewPage/);
  const preview = readFileSync(join(dir, "../src/pages/BillingPreview.tsx"), "utf8");
  assert.match(preview, /PhoneFlow/);
  assert.match(preview, /BillingDesktop/);
  assert.match(preview, /SAMPLE_PAYERS/);
  assert.match(preview, /sampleBillingSubmitters/);
});

test("issued invoices stay ISSUED and are never labeled SENT", () => {
  assert.equal(atlasInvoiceStatus("issued"), "issued");
  assert.equal(atlasInvoiceStatus("ISSUED"), "issued");
  assert.equal(atlasInvoiceStatus("draft"), "issued");
  assert.equal(atlasInvoiceStatus("sent"), "sent");
  assert.equal(atlasInvoiceStatus("paid"), "paid");
  assert.equal(atlasInvoiceStatus("void"), "void");
  assert.equal(invoiceStatusLabel("issued"), "ISSUED");
  assert.equal(invoiceStatusLabel("sent"), "SENT");
  assert.equal(invoiceStatusLabel("paid"), "PAID");
  assert.equal(invoiceStatusLabel("void"), "VOID");
  assert.equal(isOpenAtlasInvoice("issued"), true);
  assert.equal(isOpenAtlasInvoice("sent"), true);
  assert.equal(isOpenAtlasInvoice("paid"), false);
  const built = buildInvoiceDocument({
    invoiceId: "inv-sample-new",
    invoiceNumber: "INV-0099",
    issuedAt: "2026-12-12",
    dueAt: "2026-12-26",
    totalCents: 4500,
    personName: "Alex Rivera",
  });
  assert.equal(built.status, "issued");
  assert.equal(invoiceStatusLabel(built.status), "ISSUED");
});

test("sent_at parses as ISO or null and formats as Sent Mon D", () => {
  const withSent = parseLedgerInvoice({
    id: "inv-sample-sent",
    invoice_number: "INV-0007",
    issued_at: "2026-12-01",
    sent_at: "2026-12-12T15:00:00.000Z",
    due_at: "2026-12-15",
    status: "sent",
    total_cents: 15000,
    charge_ids: ["chg-1"],
  });
  const issued = parseLedgerInvoice({
    invoice_id: "inv-sample-issued",
    invoice_number: "INV-0008",
    issued_at: "2026-12-01",
    sent_at: null,
    due_at: "2026-12-15",
    status: "issued",
    total_cents: 15000,
    charge_ids: [],
  });
  assert.equal(withSent.sent_at, "2026-12-12T15:00:00.000Z");
  assert.equal(withSent.status, "sent");
  assert.equal(issued.sent_at, null);
  assert.equal(issued.status, "issued");
  assert.equal(formatInvoiceSentAt(withSent.sent_at), "Sent Dec 12");
  assert.equal(formatInvoiceSentAt(null), null);
  assert.equal(formatInvoiceSentAt("2026-12-12"), "Sent Dec 12");

  const ledger = parsePersonLedger({
    person: {
      person_id: "payer-elena",
      participant_id: "payer-elena",
      full_name: "Elena Vasquez",
    },
    balance_owed_cents: 15000,
    invoices: [
      {
        id: "inv-sample-issued",
        invoice_number: "INV-0008",
        issued_at: "2026-12-01",
        sent_at: null,
        status: "issued",
        total_cents: 15000,
        charge_ids: [],
      },
    ],
    open_charges: [],
    payments: [],
    receipts: [],
  });
  assert.equal(ledger.invoices[0].sent_at, null);
  assert.equal(ledger.invoices[0].status, "issued");
});

test("markInvoiceSent posts the TU-api mark-sent path and patches ledger state", async () => {
  const connection = { apiBase: "http://localhost:3001", adminKey: "test-key" };
  const sentAt = "2026-12-12T16:00:00.000Z";
  await withFetch(async (url, init) => {
    assert.equal(
      String(url),
      `http://localhost:3001${invoiceMarkSentPath("inv-sample-8")}`,
    );
    assert.equal(init.method, "POST");
    assert.equal(init.credentials, "include");
    assert.equal(init.headers["x-admin-key"], "test-key");
    assert.deepEqual(JSON.parse(init.body), {});
    return jsonResponse(200, {
      ok: true,
      invoice: {
        id: "inv-sample-8",
        invoice_number: "INV-0008",
        status: "sent",
        sent_at: sentAt,
        issued_at: "2026-12-01",
        due_at: "2026-12-15",
        total_cents: 15000,
        charge_ids: ["chg-sample-elena"],
      },
    });
  }, async () => {
    const result = await markInvoiceSent(connection, "inv-sample-8");
    assert.equal(result.kind, "ok");
    assert.equal(result.value.status, "sent");
    assert.equal(result.value.sent_at, sentAt);
    const patched = applyLedgerInvoiceUpdate(
      {
        person: {
          person_id: "payer-elena",
          participant_id: "payer-elena",
          full_name: "Elena Vasquez",
          email: null,
          cell_phone: null,
        },
        account: null,
        balance_owed_cents: 15000,
        open_charges: [],
        invoices: [
          {
            id: "inv-sample-8",
            invoice_number: "INV-0008",
            account_id: "acct-elena",
            participant_id: "payer-elena",
            issued_at: "2026-12-01",
            sent_at: null,
            due_at: "2026-12-15",
            status: "issued",
            total_cents: 15000,
            notes: "Unlimited",
            charge_ids: ["chg-sample-elena"],
          },
        ],
        payments: [],
        receipts: [],
        plan_name: "Unlimited",
        plan_price_cents: 15000,
      },
      result.value,
    );
    assert.equal(patched.invoices[0].status, "sent");
    assert.equal(patched.invoices[0].sent_at, sentAt);
    assert.equal(invoiceStatusLabel(patched.invoices[0].status), "SENT");
    assert.equal(formatInvoiceSentAt(patched.invoices[0].sent_at), "Sent Dec 12");
  });
});

test("markInvoiceSent surfaces void, missing, and invalid sent_at errors", async () => {
  const connection = { apiBase: "http://localhost:3001", adminKey: "test-key" };
  await withFetch(
    async () => jsonResponse(409, { ok: false, error: "invoice_already_void" }),
    async () => {
      const result = await markInvoiceSent(connection, "inv-void");
      assert.equal(result.kind, "error");
      assert.match(result.error, /void/i);
    },
  );
  await withFetch(
    async () => jsonResponse(404, { ok: false, error: "invoice_not_found" }),
    async () => {
      const result = await markInvoiceSent(connection, "inv-missing");
      assert.equal(result.kind, "error");
      assert.match(result.error, /not found/i);
    },
  );
  await withFetch(
    async () => jsonResponse(400, { ok: false, error: "invalid_sent_at" }),
    async () => {
      const result = await markInvoiceSent(connection, "inv-bad", "not-a-date");
      assert.equal(result.kind, "error");
      assert.match(result.error, /send date/i);
    },
  );
});

test("sample mark-sent flips an issued desk invoice to sent with sent_at", async () => {
  const elena = SAMPLE_PAYERS.find((row) => row.firstName === "Elena");
  const ledger = sampleLedgerFor(elena);
  const issued = ledger.invoices.find((row) => row.status === "issued");
  assert.ok(issued);
  const result = await sampleMarkInvoiceSent(ledger, issued.id);
  assert.equal(result.kind, "ok");
  assert.equal(result.value.status, "sent");
  assert.equal(formatInvoiceSentAt(result.value.sent_at), "Sent Dec 12");
  const patched = applyLedgerInvoiceUpdate(ledger, result.value);
  assert.equal(
    patched.invoices.find((row) => row.id === issued.id).status,
    "sent",
  );
});

test("charge result screens and detail pane keep issued distinct from sent", () => {
  const dir = dirname(fileURLToPath(import.meta.url));
  const phone = readFileSync(join(dir, "../src/components/billing/PhoneFlow.tsx"), "utf8");
  const result = readFileSync(join(dir, "../src/components/billing/BillingResult.tsx"), "utf8");
  const detail = readFileSync(join(dir, "../src/components/billing/DetailPane.tsx"), "utf8");
  const status = readFileSync(join(dir, "../src/components/billing/InvoiceStatus.tsx"), "utf8");
  const helpers = readFileSync(join(dir, "../src/components/billing/invoice-status.ts"), "utf8");
  assert.match(phone, /invoiceStatusLabel\(invoice\.status\)/);
  assert.equal(phone.includes('status: "sent"'), false);
  assert.equal(phone.includes('status="SENT"'), false);
  assert.match(result, /invoiceStatusLabel/);
  assert.equal(/status = "SENT"/.test(result), false);
  assert.match(detail, /Mark sent/);
  assert.match(detail, /formatInvoiceSentAt/);
  assert.match(status, /ISSUED/);
  assert.match(helpers, /return "issued"/);
  assert.match(helpers, /return "sent"/);
});
