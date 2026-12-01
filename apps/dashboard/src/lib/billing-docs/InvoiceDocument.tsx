import { DocumentActions } from "./DocumentActions.tsx";
import { AmountHero, DiamondMark } from "./parts.tsx";
import { buildInvoiceViewModel } from "./format.ts";
import type { Invoice } from "./types.ts";
import "./billing-docs.css";

export function InvoiceDocument({
  invoice,
  view = "screen",
  shareUrl,
  showChrome = true,
}: {
  invoice: Invoice;
  view?: "screen" | "print";
  shareUrl?: string;
  showChrome?: boolean;
}) {
  const model = buildInvoiceViewModel(invoice);

  return (
    <div className="bd-root" data-view={view} data-kind="invoice">
      {showChrome ? (
        <>
          <div className="bd-phone-top">
            <p className="bd-done">Done</p>
          </div>
          <div className="bd-progress" aria-hidden="true">
            <span />
          </div>
        </>
      ) : null}

      <article className="bd-screen" aria-label="Invoice">
        <p className="bd-kicker">
          <DiamondMark />
          {model.kicker}
        </p>
        <AmountHero
          currencySymbol={model.currencySymbol}
          amountDigits={model.amountDigits}
          dateLine={model.dateLine}
        />
        <div className="bd-gold-rule" aria-hidden="true" />
        <dl className="bd-fields">
          {model.rows.map((row) => (
            <div key={row.label}>
              <dt>{row.label}</dt>
              <dd>
                <span className={row.gold ? "bd-gold-text" : undefined}>{row.value}</span>
              </dd>
            </div>
          ))}
          <div>
            <dt>Amount paid</dt>
            <dd>{model.amountPaid}</dd>
          </div>
          <div>
            <dt>Balance due</dt>
            <dd>
              <span className={model.balancePositive ? "bd-gold-text" : undefined}>
                {model.balanceDue}
              </span>
            </dd>
          </div>
          {model.notes ? (
            <div>
              <dt>Note</dt>
              <dd>{model.notes}</dd>
            </div>
          ) : null}
        </dl>
        {model.invoiceNumber ? <p className="bd-code">{model.invoiceNumber}</p> : null}
      </article>

      <article className="bd-print bd-print-invoice" aria-hidden={view !== "print"}>
        <div className="bd-print-head">
          <div>
            <p className="bd-print-gym">{model.gymName}</p>
            <p className="bd-print-kind">Invoice</p>
            <p className="bd-print-number">{model.invoiceNumber}</p>
          </div>
          <dl className="bd-print-dates">
            <div>
              <dt>Issued</dt>
              <dd>{model.issued}</dd>
            </div>
            <div>
              <dt>Due</dt>
              <dd>{model.due}</dd>
            </div>
            <div>
              <dt>Status</dt>
              <dd>{model.statusLabel}</dd>
            </div>
          </dl>
        </div>
        <div className="bd-print-rule" />
        <div className="bd-print-bill">
          <div>
            <h2>Bill to</h2>
            <p>{model.billToName}</p>
            {model.billToPlan ? <p>{model.billToPlan}</p> : null}
            {model.billToEmail ? <p>{model.billToEmail}</p> : null}
            {model.billToAddress.map((line) => (
              <p key={line}>{line}</p>
            ))}
          </div>
        </div>
        <div className="bd-print-rule" />
        <table className="bd-print-lines">
          <thead>
            <tr>
              <th>Description</th>
              <th className="bd-num">Amount</th>
            </tr>
          </thead>
          <tbody>
            {model.lineItems.map((item, index) => (
              <tr key={`${item.description}-${index}`}>
                <td>
                  {item.quantity ? `${item.quantity} × ` : ""}
                  {item.description}
                </td>
                <td className="bd-num">{item.amount}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <dl className="bd-print-totals">
          <div>
            <dt>Subtotal</dt>
            <dd>{model.subtotal}</dd>
          </div>
          {model.discount ? (
            <div>
              <dt>Discount</dt>
              <dd>{model.discount}</dd>
            </div>
          ) : null}
          <div>
            <dt>Total</dt>
            <dd>{model.total}</dd>
          </div>
          <div>
            <dt>Amount paid</dt>
            <dd>{model.amountPaid}</dd>
          </div>
          <div className="bd-balance">
            <dt>Balance due</dt>
            <dd>{model.balanceDue}</dd>
          </div>
        </dl>
        {model.notes ? <p className="bd-print-when">{model.notes}</p> : null}
      </article>

      <DocumentActions kind="invoice" invoice={invoice} shareUrl={shareUrl} />
    </div>
  );
}
