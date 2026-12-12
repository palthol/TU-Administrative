import {
  createPlaceholder,
  type EnrollmentResult,
} from "../../lib/enrollment-api.ts";
import type { PlaceholderRequest } from "../../lib/enrollment.ts";
import { householdAccountName, type PayerPerson } from "./payer-search.ts";

export const BILLING_ACCOUNT_PLACEHOLDER_REASON =
  "Billing account created from payer picker";

export type AdminConnection = { apiBase: string; adminKey: string };

export type CreatedPayerAccount = {
  accountId: string;
  accountName: string;
};

export function payerAccountRequest(person: PayerPerson): PlaceholderRequest {
  return {
    first_name: person.firstName.trim(),
    last_name: person.lastName.trim(),
    placeholder_reason: BILLING_ACCOUNT_PLACEHOLDER_REASON,
    account_name: householdAccountName(person),
  };
}

/**
 * Creates a billing account the same way Enrollment does: POST
 * `/api/admin/participants/placeholders` with `account_name` (not `account_id`).
 * The composing Billing screen can pass a different `onCreateAccount` once a
 * dedicated attach-account route exists for people who already have a participant id.
 */
export async function createPayerAccount(
  connection: AdminConnection,
  person: PayerPerson,
  signal?: AbortSignal,
): Promise<EnrollmentResult<CreatedPayerAccount>> {
  const body = payerAccountRequest(person);
  const result = await createPlaceholder(connection, body, signal);
  if (result.kind !== "ok") return result;
  const accountId = result.value.account_id?.trim();
  if (!accountId) {
    return {
      kind: "error",
      error: "The account was created, but no account id was returned.",
    };
  }
  return {
    kind: "ok",
    value: {
      accountId,
      accountName: body.account_name ?? accountId,
    },
  };
}

export function withCreatedAccount(
  person: PayerPerson,
  created: CreatedPayerAccount,
): PayerPerson {
  return {
    ...person,
    accountId: created.accountId,
    accountName: created.accountName,
  };
}
