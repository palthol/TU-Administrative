export type AtlasInvoiceStatus = "sent" | "paid" | "void";

export function atlasInvoiceStatus(raw: string | null | undefined): AtlasInvoiceStatus {
  const value = (raw ?? "").trim().toLowerCase();
  if (value === "paid") return "paid";
  if (value === "void") return "void";
  return "sent";
}

export function InvoiceStatus({ status }: { status: string }) {
  const kind = atlasInvoiceStatus(status);
  if (kind === "paid") {
    return (
      <span className="inline-flex items-center gap-2 font-atlas-mono text-[11px] tracking-[0.14em] text-stone">
        <span aria-hidden="true">●</span>
        PAID
      </span>
    );
  }
  if (kind === "void") {
    return (
      <span className="inline-flex items-center gap-2 font-atlas-mono text-[11px] tracking-[0.14em] text-stone opacity-70">
        <span aria-hidden="true">—</span>
        VOID
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-2 font-atlas-mono text-[11px] tracking-[0.14em] text-bone">
      <span aria-hidden="true">○</span>
      <span className="border-b border-gold pb-[3px]">SENT</span>
    </span>
  );
}
