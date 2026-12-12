import type { Invoice, Receipt } from "./types.ts";

/** Obviously fake ledger objects for preview, tests, and stories. */
export const SAMPLE_RECEIPT: Receipt = {
  receipt_id: "rcpt_sample_7f3k9q2m",
  receipt_code: "TU-7F3K9Q2M",
  payer_name: "Alex Rivera",
  payer_email: "alex.rivera@example.invalid",
  plan_name: "Basic Group Plan",
  balance_remaining_cents: 0,
  gym_name: "Temple Underground",
  payment: {
    payment_id: "pay_sample_12550",
    account_id: "acct_sample_rivera",
    amount_cents: 12550,
    method: "cash",
    paid_at: "2026-12-01T14:14:00.000Z",
    issued_by: "Singh",
    notes: null,
    allocations: [
      {
        charge_id: "chg_sample_december",
        amount_cents: 12550,
        charge: {
          charge_id: "chg_sample_december",
          description: "Basic Group Plan — December",
          amount_cents: 12550,
          due_at: "2026-12-01",
          plan_name: "Basic Group Plan",
        },
      },
    ],
  },
};

export const SAMPLE_INVOICE: Invoice = {
  invoice_id: "inv_sample_0056",
  invoice_number: "INV-0056",
  issued_at: "2026-12-01T14:14:00.000Z",
  due_at: "2026-12-15",
  status: "sent",
  gym_name: "Temple Underground",
  bill_to: {
    name: "Alex Rivera",
    email: "alex.rivera@example.invalid",
    plan_name: "Basic Group Plan",
    account_name: "Rivera sample account",
  },
  line_items: [
    {
      charge_id: "chg_sample_december",
      description: "Basic Group Plan — December",
      quantity: 1,
      unit_amount_cents: 12550,
      amount_cents: 12550,
    },
  ],
  subtotal_cents: 12550,
  discount_cents: 0,
  total_cents: 12550,
  amount_paid_cents: 0,
  balance_due_cents: 12550,
  notes: null,
};

export const SAMPLE_RECEIPT_SHARE_URL =
  "http://localhost:5174/dev/billing-docs#receipt";
export const SAMPLE_INVOICE_SHARE_URL =
  "http://localhost:5174/dev/billing-docs#invoice";
