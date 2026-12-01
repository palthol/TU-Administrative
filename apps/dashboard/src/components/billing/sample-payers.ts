import type { PayerPerson } from "./payer-search.ts";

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
    accountId: null,
    accountName: null,
  },
];

export const SAMPLE_RECENT_PAYER_IDS = ["payer-elena", "payer-alex"];
