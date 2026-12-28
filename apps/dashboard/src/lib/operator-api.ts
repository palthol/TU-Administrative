import { adminFetch } from "./admin-api";
import { hasFromLoginFlag, redirectToLogin } from "./login-url";
import { agendaQuery } from "./operator";
import {
  SESSION_LIST_LIMIT,
  SESSION_LIST_MAX_PAGES,
  parseScheduledSession,
  sessionListQuery,
  sessionsInRange,
  type ScheduledSession,
} from "./scheduling";

export async function readAdmin<T>(
  base: string,
  key: string,
  path: string,
  signal?: AbortSignal,
): Promise<T> {
  const timedSignal = AbortSignal.timeout(15000);
  const { ok, status, data } = await adminFetch<
    T & { ok?: boolean; error?: string }
  >(base, key, path, {
    signal: signal ? AbortSignal.any([signal, timedSignal]) : timedSignal,
  });
  if (status === 401) {
    if (key.trim()) {
      window.dispatchEvent(new Event("operator-session-expired"));
    } else if (hasFromLoginFlag(globalThis.location?.href ?? "")) {
      throw new Error("Signed in, but this app could not load your session. Try signing in again.");
    } else {
      const returnTo = globalThis.location?.href ?? "";
      redirectToLogin(returnTo);
      throw new Error("Unauthorized.");
    }
  }
  if (!ok || data.ok !== true) {
    if (status === 401) throw new Error("Session expired. Unlock again.");
    if (status === 403)
      throw new Error("Your staff role cannot access this information.");
    throw new Error(`Unavailable: ${data.error || `HTTP ${status}`}.`);
  }
  const shape = data as Record<string, unknown>;
  const listPath =
    /\/participants\/search|\/reporting\/views\/|\/waivers\?|\/scheduling(?:-v2)?\/sessions\?|\/billing\/(operating-expenses|marketing-leads)/.test(
      path,
    );
  if (listPath && !Array.isArray(shape.rows))
    throw new Error(
      "The API returned an incomplete list. Retry or check the API version.",
    );
  if (
    path.includes("/summary/primary-kpis") &&
    (!shape.kpis || typeof shape.kpis !== "object")
  )
    throw new Error("The API returned an incomplete summary.");
  if (path.includes("/summary/primary-kpis")) {
    const kpis = shape.kpis as Record<string, unknown>;
    for (const field of [
      "expected_revenue_open_due_cents",
      "total_visitors_present_checkins",
      "current_monthly_members_active_count",
    ]) {
      const value = kpis[field];
      if (
        (typeof value !== "number" &&
          !(typeof value === "string" && /^\d+$/.test(value))) ||
        !Number.isSafeInteger(Number(value))
      )
        throw new Error("The API returned an incomplete summary.");
    }
  }
  if (
    /\/scheduling\/sessions\/[^?]+$/.test(path) &&
    (!shape.session || !Array.isArray(shape.attendance))
  )
    throw new Error("The API returned incomplete attendance.");
  return data;
}

export async function readSessionWindow(
  base: string,
  key: string,
  start: string,
  end: string,
  signal?: AbortSignal,
): Promise<{ rows: ScheduledSession[]; partial: boolean }> {
  const rows: ScheduledSession[] = [];
  for (let page = 0; page < SESSION_LIST_MAX_PAGES; page++) {
    const data = await readAdmin<{ rows: unknown[] }>(
      base,
      key,
      sessionListQuery(start, end, page * SESSION_LIST_LIMIT),
      signal,
    );
    if (!Array.isArray(data.rows)) {
      throw new Error("Class response is incomplete.");
    }
    for (const row of data.rows) {
      const parsed = parseScheduledSession(row);
      if (parsed) rows.push(parsed);
    }
    if (data.rows.length < SESSION_LIST_LIMIT) {
      return { rows: sessionsInRange(rows, start, end), partial: false };
    }
  }
  return { rows: sessionsInRange(rows, start, end), partial: true };
}

export async function readAgenda(
  base: string,
  key: string,
  day: string,
  signal?: AbortSignal,
): Promise<{ rows: ScheduledSession[]; partial: boolean }> {
  agendaQuery(day);
  return readSessionWindow(base, key, day, day, signal);
}
