export const BILLING_PRINT_ATTR = "data-billing-print";
export type BillingPrintKind = "receipt" | "invoice";

export function applyBillingPrintKind(kind: BillingPrintKind): void {
  globalThis.document?.documentElement?.setAttribute(BILLING_PRINT_ATTR, kind);
}

export function printBillingDocument(
  kind: BillingPrintKind,
  printFn?: () => void,
): void {
  applyBillingPrintKind(kind);
  if (printFn) {
    printFn();
    return;
  }
  globalThis.window?.print();
}
