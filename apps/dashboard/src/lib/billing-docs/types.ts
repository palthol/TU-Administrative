export const PAYMENT_METHODS = [
  "cash",
  "card",
  "cashapp",
  "venmo",
  "paypal",
  "zelle",
  "other",
] as const;

export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export type ChargeStatus = "open" | "partial" | "paid" | "void";

export type Charge = {
  charge_id: string;
  description: string;
  amount_cents: number;
  due_at?: string | null;
  status?: ChargeStatus;
  plan_name?: string | null;
};

export type PaymentAllocation = {
  charge_id: string;
  amount_cents: number;
  charge?: Pick<
    Charge,
    "charge_id" | "description" | "amount_cents" | "due_at" | "plan_name"
  >;
};

export type Payment = {
  payment_id: string;
  account_id: string;
  amount_cents: number;
  method: PaymentMethod;
  paid_at: string;
  issued_by: string;
  reference?: string | null;
  notes?: string | null;
  allocations: PaymentAllocation[];
};

export type Receipt = {
  receipt_id: string;
  receipt_code: string;
  payment: Payment;
  payer_name: string;
  payer_email?: string | null;
  plan_name?: string | null;
  balance_remaining_cents: number;
  gym_name?: string;
};

export type InvoiceLineItem = {
  charge_id?: string | null;
  description: string;
  quantity: number;
  unit_amount_cents: number;
  amount_cents: number;
};

export type InvoiceBillTo = {
  name: string;
  email?: string | null;
  plan_name?: string | null;
  account_name?: string | null;
  address_lines?: string[];
};

export type InvoiceStatus = "draft" | "issued" | "sent" | "paid" | "void";

export type Invoice = {
  invoice_id: string;
  invoice_number: string;
  issued_at: string;
  due_at: string;
  bill_to: InvoiceBillTo;
  line_items: InvoiceLineItem[];
  subtotal_cents: number;
  discount_cents?: number;
  total_cents: number;
  amount_paid_cents: number;
  balance_due_cents: number;
  status: InvoiceStatus;
  notes?: string | null;
  gym_name?: string;
};

export type DocumentRow = {
  label: string;
  value: string;
  hint?: string;
  gold?: boolean;
};

export type AppliedChargeRow = {
  description: string;
  amount: string;
};

export type ReceiptViewModel = {
  gymName: string;
  title: string;
  kicker: string;
  amount: string;
  currencySymbol: string;
  amountDigits: string;
  dateLine: string;
  rows: DocumentRow[];
  appliedTo: AppliedChargeRow[];
  balanceRemaining: string;
  balancePositive: boolean;
  receiptCode: string;
  notes: string;
};

export type InvoiceViewModel = {
  gymName: string;
  title: string;
  kicker: string;
  amount: string;
  currencySymbol: string;
  amountDigits: string;
  dateLine: string;
  rows: DocumentRow[];
  statusLabel: string;
  status: InvoiceStatus;
  invoiceNumber: string;
  billToName: string;
  billToPlan: string;
  billToEmail: string;
  billToAddress: string[];
  issued: string;
  due: string;
  lineItems: Array<{
    description: string;
    quantity: string;
    amount: string;
  }>;
  subtotal: string;
  discount: string | null;
  total: string;
  amountPaid: string;
  balanceDue: string;
  balancePositive: boolean;
  notes: string;
};
