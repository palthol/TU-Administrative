import { payerDisplayName, type PayerPerson } from "./payer-search.ts";
import {
  buildInvoiceDocument,
  buildReceiptDocument,
  displayMethodFor,
  paymentBlockMessage,
  paymentRecordGate,
} from "./flow-logic.ts";
import type {
  BillingResult,
  LedgerInvoice,
  PersonLedger,
  UpdatedSubscriptionSchedule,
} from "../../lib/billing-ledger.ts";
import type { PhoneFlowSubmitters } from "./PhoneFlow.tsx";
import { atlasInvoiceStatus } from "./invoice-status.ts";

/** Fake desk sample only — never real athlete data. */
export const SAMPLE_PAYERS: PayerPerson[] = [
  {
    id: "payer-elena",
    firstName: "Elena",
    lastName: "Vasquez",
    plan: "Unlimited",
    balanceOwedCents: 15000,
    accountId: "acct-elena",
    accountName: "Vasquez household",
  },
  {
    id: "payer-alex",
    firstName: "Alex",
    lastName: "Rivera",
    plan: "Basic Group Plan",
    balanceOwedCents: 0,
    accountId: "acct-alex",
    accountName: "Rivera household",
  },
  {
    id: "payer-priya",
    firstName: "Priya",
    lastName: "Natarajan",
    plan: "Youth BJJ",
    balanceOwedCents: 8500,
    accountId: "acct-priya",
    accountName: "Natarajan household",
  },
  {
    id: "payer-marcus",
    firstName: "Marcus",
    lastName: "Cole",
    plan: "Basic Group Plan",
    balanceOwedCents: 0,
    accountId: "acct-marcus",
    accountName: "Cole household",
  },
  {
    id: "payer-jordan",
    firstName: "Jordan",
    lastName: "Blake",
    plan: null,
    balanceOwedCents: 0,
    accountId: null,
    accountName: null,
  },
  {
    id: "payer-quinn",
    firstName: "Quinn",
    lastName: "Morrow",
    plan: "No plan yet",
    balanceOwedCents: 4200,
    accountId: "acct-quinn",
    accountName: "Morrow household",
  },
];

export const SAMPLE_RECENT_PAYER_IDS = ["payer-elena", "payer-alex"];

/** Fake desk ledger for the desktop preview. Invented numbers only. */
export function sampleLedgerFor(person: PayerPerson): PersonLedger {
  const names = `${person.firstName} ${person.lastName}`.trim();
  if (person.id === "payer-elena") {
    return {
      person: {
        person_id: person.id,
        participant_id: person.id,
        full_name: names,
        email: "elena.vasquez@example.invalid",
        cell_phone: null,
      },
      account: {
        account_id: person.accountId ?? "acct-elena",
        role: "payer",
        status: "active",
        primary_contact_name: names,
        primary_contact_email: "elena.vasquez@example.invalid",
        primary_contact_phone: null,
      },
      balance_owed_cents: person.balanceOwedCents,
      open_charges: [
        {
          id: "chg-sample-elena",
          account_id: person.accountId,
          participant_id: person.id,
          amount_cents: 15000,
          outstanding_cents: 15000,
          due_at: "2026-12-18",
          status: "open",
          description: "Unlimited",
          notes: "Unlimited",
          charge_kind: "manual",
          created_at: "2026-12-04",
        },
      ],
      invoices: [
        {
          id: "inv-sample-8",
          invoice_number: "INV-0008",
          account_id: person.accountId,
          participant_id: person.id,
          issued_at: "2026-12-01",
          sent_at: null,
          due_at: "2026-12-15",
          status: "issued",
          total_cents: 15000,
          notes: "Unlimited",
          charge_ids: ["chg-sample-elena"],
        },
        {
          id: "inv-sample-7",
          invoice_number: "INV-0007",
          account_id: person.accountId,
          participant_id: person.id,
          issued_at: "2026-12-04",
          sent_at: "2026-12-04T15:00:00.000Z",
          due_at: "2026-12-18",
          status: "sent",
          total_cents: 15000,
          notes: "Unlimited",
          charge_ids: ["chg-sample-elena-sent"],
        },
        {
          id: "inv-sample-4",
          invoice_number: "INV-0004",
          account_id: person.accountId,
          participant_id: person.id,
          issued_at: "2026-11-01",
          sent_at: "2026-11-02T15:00:00.000Z",
          due_at: "2026-11-15",
          status: "paid",
          total_cents: 15000,
          notes: "Unlimited",
          charge_ids: ["chg-sample-paid"],
        },
        {
          id: "inv-sample-1",
          invoice_number: "INV-0001",
          account_id: person.accountId,
          participant_id: person.id,
          issued_at: "2026-10-01",
          sent_at: null,
          due_at: "2026-10-15",
          status: "void",
          total_cents: 4500,
          notes: "Dropped session",
          charge_ids: ["chg-sample-void"],
        },
      ],
      payments: [
        {
          id: "pay-sample-elena",
          account_id: person.accountId,
          amount_cents: 15000,
          method: "card",
          status: "posted",
          paid_at: "2026-11-12T15:00:00.000Z",
          notes: null,
          created_at: "2026-11-12T15:00:00.000Z",
          allocations: [],
        },
      ],
      receipts: [
        {
          id: "rcpt-sample-elena",
          receipt_number: "TU-E1E1E1",
          receipt_kind: "money_in",
          payment_id: "pay-sample-elena",
          account_id: person.accountId,
          amount_cents: 15000,
          issued_at: "2026-11-12T15:00:00.000Z",
          issued_by: "Singh",
        },
      ],
      plan_name: person.plan,
      plan_price_cents: 15000,
      subscription_id: "sub-sample-elena",
      billing_day: 16,
      next_charge_date: "2026-12-16",
    };
  }
  return {
    person: {
      person_id: person.id,
      participant_id: person.id,
      full_name: names,
      email: null,
      cell_phone: null,
    },
    account: person.accountId
      ? {
          account_id: person.accountId,
          role: "payer",
          status: "active",
          primary_contact_name: names,
          primary_contact_email: null,
          primary_contact_phone: null,
        }
      : null,
    balance_owed_cents: person.balanceOwedCents,
    open_charges: [],
    invoices: [],
    payments: [],
    receipts: [],
    plan_name: person.plan,
    plan_price_cents: null,
    subscription_id: person.plan ? `sub-sample-${person.id}` : null,
    billing_day: null,
    next_charge_date: null,
  };
}

/** Preview-only mark-sent. Invented timestamps only. */
export async function sampleMarkInvoiceSent(
  ledger: PersonLedger,
  invoiceId: string,
): Promise<BillingResult<LedgerInvoice>> {
  const row = ledger.invoices.find((invoice) => invoice.id === invoiceId);
  if (!row) return { kind: "error", error: "Invoice not found." };
  if (atlasInvoiceStatus(row.status) === "void") {
    return { kind: "error", error: "This invoice is already void." };
  }
  return {
    kind: "ok",
    value: {
      ...row,
      status: "sent",
      sent_at: "2026-12-12T16:00:00.000Z",
    },
  };
}

/** Preview-only schedule save. Invented dates only. */
export async function sampleUpdateSubscriptionSchedule(
  ledger: PersonLedger,
  subscriptionId: string,
  input: { billing_day: number | null; next_charge_date: string | null },
): Promise<BillingResult<UpdatedSubscriptionSchedule>> {
  if (!ledger.subscription_id || ledger.subscription_id !== subscriptionId) {
    return { kind: "error", error: "Subscription not found." };
  }
  return {
    kind: "ok",
    value: {
      subscription_id: subscriptionId,
      account_id: ledger.account?.account_id ?? null,
      participant_id: ledger.person.participant_id,
      plan_definition_id: null,
      status: "active",
      billing_day: input.billing_day,
      next_charge_date: input.next_charge_date,
      automatic_billing_starts_at: input.next_charge_date,
    },
  };
}

/** In-memory preview adapter. Invented names and amounts only. */
export function sampleBillingSubmitters(
  balances: Map<string, number>,
): PhoneFlowSubmitters {
  let invoiceSerial = 56;
  return {
    async recordPayment({ person, amountCents, methodId, otherNote }) {
      const owed = balances.get(person.id) ?? person.balanceOwedCents;
      const gate = paymentRecordGate(amountCents, owed);
      if (!gate.ok) {
        return {
          kind: "blocked",
          error: paymentBlockMessage(gate.reason),
          balanceOwedCents: owed,
        };
      }
      const remaining = owed - amountCents;
      balances.set(person.id, remaining);
      const receiptId = `rcpt-sample-${person.id}`;
      return {
        kind: "ok",
        value: {
          payment: {
            payment_id: `pay-sample-${person.id}`,
            receipt_id: receiptId,
            account_id: person.accountId,
            participant_id: person.id,
            amount_cents: amountCents,
            allocations: [],
            balance_owed_cents: remaining,
          },
          receipt: buildReceiptDocument({
            receiptId,
            paymentId: `pay-sample-${person.id}`,
            accountId: person.accountId ?? person.id,
            amountCents,
            method: displayMethodFor(methodId),
            paidAt: new Date().toISOString(),
            issuedBy: "Singh",
            notes: otherNote.trim() || null,
            payerName: payerDisplayName(person),
            planName: person.plan,
            balanceRemainingCents: remaining,
          }),
        },
      };
    },
    async createCharge({ person, amountCents, dueAt, description }) {
      invoiceSerial += 1;
      const number = `INV-${String(invoiceSerial).padStart(4, "0")}`;
      const issuedAt = new Date().toISOString().slice(0, 10);
      const nextOwed = (balances.get(person.id) ?? person.balanceOwedCents) + amountCents;
      balances.set(person.id, nextOwed);
      return {
        kind: "ok",
        value: {
          created: {
            invoice_id: `inv-sample-${invoiceSerial}`,
            invoice_number: number,
            account_id: person.accountId,
            participant_id: person.id,
            issued_at: issuedAt,
            sent_at: null,
            due_at: dueAt,
            status: "issued",
            total_cents: amountCents,
            charge_ids: [`chg-sample-${invoiceSerial}`],
          },
          invoice: buildInvoiceDocument({
            invoiceId: `inv-sample-${invoiceSerial}`,
            invoiceNumber: number,
            issuedAt,
            dueAt,
            totalCents: amountCents,
            personName: payerDisplayName(person),
            planName: person.plan,
            accountName: person.accountName,
            description,
            status: "issued",
          }),
        },
      };
    },
  };
}
