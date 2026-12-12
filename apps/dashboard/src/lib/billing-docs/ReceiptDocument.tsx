import { DocumentActions } from "./DocumentActions.tsx";
import { AmountHero, CheckMark } from "./parts.tsx";
import { buildReceiptViewModel } from "./format.ts";
import type { Receipt } from "./types.ts";
import "./billing-docs.css";

export function ReceiptDocument({
  receipt,
  view = "screen",
  shareUrl,
  showChrome = true,
}: {
  receipt: Receipt;
  view?: "screen" | "print";
  shareUrl?: string;
  showChrome?: boolean;
}) {
  const model = buildReceiptViewModel(receipt);

  return (
    <div className="bd-root" data-view={view} data-kind="receipt">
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

      <article className="bd-screen" aria-label="Receipt">
        <p className="bd-kicker">
          <CheckMark />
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
              <dd>{row.value}</dd>
            </div>
          ))}
          {model.appliedTo.map((row, index) => (
            <div key={`applied-${index}`}>
              <dt>{index === 0 ? "Applied to" : ""}</dt>
              <dd>
                <span className="bd-applied">
                  <span>{row.description}</span>
                  {row.amount ? <span>{row.amount}</span> : null}
                </span>
              </dd>
            </div>
          ))}
          <div>
            <dt>Balance</dt>
            <dd>
              <span className={model.balancePositive ? "bd-gold-text" : undefined}>
                {model.balanceRemaining}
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
        {model.receiptCode ? <p className="bd-code">{model.receiptCode}</p> : null}
      </article>

      <article className="bd-print bd-print-receipt" aria-hidden={view !== "print"}>
        <p className="bd-print-gym">{model.gymName}</p>
        <p className="bd-print-kind">Receipt</p>
        <p className="bd-print-amount">{model.amount}</p>
        <p className="bd-print-when">{model.dateLine}</p>
        <div className="bd-print-rule" />
        <dl className="bd-print-fields">
          {model.rows.map((row) => (
            <div key={row.label}>
              <dt>{row.label}</dt>
              <dd>{row.value}</dd>
            </div>
          ))}
          {model.appliedTo.map((row, index) => (
            <div key={`print-applied-${index}`}>
              <dt>{index === 0 ? "Applied to" : ""}</dt>
              <dd>
                {row.description}
                {row.amount ? ` · ${row.amount}` : ""}
              </dd>
            </div>
          ))}
          <div>
            <dt>Balance remaining</dt>
            <dd>{model.balanceRemaining}</dd>
          </div>
          {model.notes ? (
            <div>
              <dt>Note</dt>
              <dd>{model.notes}</dd>
            </div>
          ) : null}
        </dl>
        {model.receiptCode ? <p className="bd-print-code">{model.receiptCode}</p> : null}
      </article>

      <DocumentActions kind="receipt" receipt={receipt} shareUrl={shareUrl} />
    </div>
  );
}
