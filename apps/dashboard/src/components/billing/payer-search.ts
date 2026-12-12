export type PayerPerson = {
  id: string;
  firstName: string;
  lastName: string;
  plan: string | null;
  balanceOwedCents: number;
  accountId: string | null;
  accountName: string | null;
};

export type NameSegment = {
  text: string;
  match: boolean;
};

export function payerDisplayName(person: Pick<PayerPerson, "firstName" | "lastName">): string {
  return `${person.firstName} ${person.lastName}`.trim();
}

export function payerInitials(person: Pick<PayerPerson, "firstName" | "lastName">): string {
  const first = person.firstName.trim().charAt(0);
  const last = person.lastName.trim().charAt(0);
  return `${first}${last}`.toUpperCase();
}

export function payerFirstName(person: Pick<PayerPerson, "firstName">): string {
  return person.firstName.trim() || "this person";
}

export function hasBillingAccount(person: Pick<PayerPerson, "accountId">): boolean {
  return Boolean(person.accountId?.trim());
}

export function formatOwedList(cents: number): string | null {
  if (!Number.isSafeInteger(cents) || cents <= 0) return null;
  const dollars = Math.floor(cents / 100);
  const fraction = String(Math.abs(cents % 100)).padStart(2, "0");
  return `${dollars.toLocaleString("en-US")}.${fraction}`;
}

export function matchesPayerQuery(person: PayerPerson, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const name = payerDisplayName(person).toLowerCase();
  if (name.includes(q)) return true;
  return payerInitials(person).toLowerCase() === q;
}

export function highlightName(name: string, query: string): NameSegment[] {
  const q = query.trim();
  if (!q) return [{ text: name, match: false }];
  const index = name.toLowerCase().indexOf(q.toLowerCase());
  if (index < 0) return [{ text: name, match: false }];
  const before = name.slice(0, index);
  const hit = name.slice(index, index + q.length);
  const after = name.slice(index + q.length);
  const parts: NameSegment[] = [];
  if (before) parts.push({ text: before, match: false });
  parts.push({ text: hit, match: true });
  if (after) parts.push({ text: after, match: false });
  return parts;
}

export function rankPayers(
  people: PayerPerson[],
  query: string,
  recentIds: string[] = [],
): PayerPerson[] {
  const matched = people.filter((person) => matchesPayerQuery(person, query));
  const recentIndex = new Map(recentIds.map((id, index) => [id, index]));
  return matched.slice().sort((a, b) => {
    const aRecent = recentIndex.has(a.id);
    const bRecent = recentIndex.has(b.id);
    if (aRecent !== bRecent) return aRecent ? -1 : 1;
    if (aRecent && bRecent) {
      return (recentIndex.get(a.id) ?? 0) - (recentIndex.get(b.id) ?? 0);
    }
    return payerDisplayName(a).localeCompare(payerDisplayName(b));
  });
}

export function householdAccountName(
  person: Pick<PayerPerson, "firstName" | "lastName" | "accountName">,
): string {
  const existing = person.accountName?.trim();
  if (existing) return existing;
  const last = person.lastName.trim();
  if (last) return `${last} household`;
  const name = payerDisplayName(person);
  return name ? `${name} household` : "Household";
}

export function emptyPayerMessage(query: string): string {
  const q = query.trim();
  return q ? `No one matches “${q}”.` : "No people to show.";
}
