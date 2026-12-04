# Billing documents (dashboard)

Reusable receipt and invoice documents for the Billing area in
`apps/dashboard`. The Cash App-style Billing flow (`PhoneFlow`) builds these
typed objects after a ledger payment or numbered invoice, then offers Print,
Share, and PDF. The module itself does not call the API.

| Path | What |
| --- | --- |
| `apps/dashboard/src/lib/billing-docs` | Types, formatters, print/share/mailto/PDF helpers, React templates |
| `/dev/billing-docs` | Sample preview (fake Alex Rivera / Singh data). No auth, no API. |

## Ledger shapes

Money is integer cents. Identifiers stay on the typed objects and are **not**
printed; documents show `TU-XXXXXXXX` / `INV-00xx` instead.

- `Payment` — method, amount, `paid_at`, `issued_by`, allocations onto charges
- `Receipt` — code, payer, plan, payment, charges paid, `balance_remaining_cents`
- `Invoice` — number, issue/due, bill-to, line items, totals, amount paid, balance due
- `Charge` — description, amount, due date, status (referenced from allocations)

## Operator actions

| Action | Behavior |
| --- | --- |
| Print | Sets `data-billing-print` and calls `window.print()`. Screen is cellar/bone; print is black on white letter. |
| PDF | `pdf-lib` (already in the dashboard). Helvetica/Courier, black on white. |
| Share | Web Share API; fallback copies the document link. |
| Email | `mailto:` helper with subject + body. Drafts on-device only. |

## Preview

`http://localhost:5174/dev/billing-docs` (also `#receipt`, `#invoice`, `#receipt-print`).
Sample names and amounts match the Atlas billing mock; they are not athlete records.
