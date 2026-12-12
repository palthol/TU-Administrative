export function HairRule({ className = "" }: { className?: string }) {
  return (
    <div className={`bd-actions-rule ${className}`.trim()} aria-hidden="true">
      <span className="bd-x bd-x-l" />
      <span className="bd-x bd-x-r" />
    </div>
  );
}

export function CheckMark() {
  return (
    <svg className="bd-mark" viewBox="0 0 18 18" aria-hidden="true">
      <rect x="0.5" y="0.5" width="17" height="17" fill="none" stroke="currentColor" />
      <path
        d="M4.6 9.2 L7.6 12.2 L13.4 5.6"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.2"
      />
    </svg>
  );
}

export function DiamondMark() {
  return (
    <svg className="bd-mark" viewBox="0 0 18 18" aria-hidden="true">
      <rect x="0.5" y="0.5" width="17" height="17" fill="none" stroke="currentColor" />
      <path
        d="M9 4.2 L13.8 9 L9 13.8 L4.2 9 Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1"
      />
    </svg>
  );
}

export function PrintIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path
        d="M4.5 5V2.5h7V5M4.5 11.5h-2v-5h11v5h-2M4.5 9.5h7v4h-7z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1"
      />
    </svg>
  );
}

export function ShareIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path
        d="M8 9.5V2.5M8 2.5 L5.5 5M8 2.5 L10.5 5M3.5 8.5v4.5h9V8.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1"
      />
    </svg>
  );
}

export function PdfIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path
        d="M4.5 2.5h5l3 3v8h-8zM9.5 2.5v3h3"
        fill="none"
        stroke="currentColor"
        strokeWidth="1"
      />
    </svg>
  );
}

export function AmountHero({
  currencySymbol,
  amountDigits,
  dateLine,
}: {
  currencySymbol: string;
  amountDigits: string;
  dateLine: string;
}) {
  return (
    <header className="bd-hero">
      <p className="bd-amount">
        <span className="bd-currency">{currencySymbol}</span>
        {amountDigits}
      </p>
      {dateLine ? <p className="bd-when">{dateLine}</p> : null}
    </header>
  );
}
