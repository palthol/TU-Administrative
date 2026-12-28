import { adminFetch } from "./admin-api.ts";
import { hasFromLoginFlag, redirectToLogin } from "./login-url.ts";
import {
  API_UNAVAILABLE_MESSAGE,
  GENERATE_SESSIONS_PATH,
  isUnavailableStatus,
  parseGenerateSessionsResult,
  parseScheduledSession,
  schedulingErrorMessage,
  sessionDetailPath,
  type GenerateSessionsResult,
  type ScheduledSession,
  type SchedulingResult,
} from "./scheduling.ts";

type Connection = { apiBase: string; adminKey: string };

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function noteUnauthorized(adminKey: string): string {
  if (adminKey.trim()) {
    globalThis.window?.dispatchEvent(new Event("operator-session-expired"));
    return "Session expired. Unlock again.";
  }
  if (hasFromLoginFlag(globalThis.location?.href ?? "")) {
    return "Signed in, but this app could not load your session. Try signing in again.";
  }
  const returnTo = globalThis.location?.href ?? "";
  if (returnTo) redirectToLogin(returnTo);
  return "Unauthorized.";
}

function classifyFailure(
  status: number,
  data: unknown,
  adminKey: string,
): Exclude<SchedulingResult<never>, { kind: "ok"; value: never }> {
  if (status === 401) {
    return { kind: "error", error: noteUnauthorized(adminKey) };
  }
  if (isUnavailableStatus(status)) return { kind: "unavailable" };
  return {
    kind: "error",
    error: schedulingErrorMessage(status, data, `HTTP ${status}`),
  };
}

async function schedulingFetch<T>(
  connection: Connection,
  path: string,
  options: {
    method?: string;
    json?: unknown;
    signal?: AbortSignal;
    map: (data: unknown) => T | null;
    incomplete: string;
  },
): Promise<SchedulingResult<T>> {
  if (options.signal?.aborted) return { kind: "aborted" };
  try {
    const timed = AbortSignal.timeout(15000);
    const { ok, status, data } = await adminFetch(
      connection.apiBase,
      connection.adminKey,
      path,
      {
        method: options.method,
        json: options.json,
        signal: options.signal
          ? AbortSignal.any([options.signal, timed])
          : timed,
      },
    );
    if (options.signal?.aborted) return { kind: "aborted" };
    const payload = asRecord(data);
    if (!ok || payload?.ok === false) {
      return classifyFailure(status, data, connection.adminKey);
    }
    const value = options.map(data);
    if (value == null) return { kind: "error", error: options.incomplete };
    return { kind: "ok", value };
  } catch (error) {
    if (options.signal?.aborted) return { kind: "aborted" };
    if (error instanceof Error && error.name === "AbortError") {
      return { kind: "aborted" };
    }
    if (error instanceof Error && error.name === "TimeoutError") {
      return { kind: "unavailable" };
    }
    return { kind: "unavailable" };
  }
}

export async function readSessionDetail(
  connection: Connection,
  sessionId: string,
  signal?: AbortSignal,
): Promise<SchedulingResult<ScheduledSession>> {
  return schedulingFetch(connection, sessionDetailPath(sessionId), {
    signal,
    incomplete: "The session response was incomplete.",
    map: (data) => parseScheduledSession(asRecord(data)?.session),
  });
}

export async function generateFourWeeks(
  connection: Connection,
  signal?: AbortSignal,
): Promise<SchedulingResult<GenerateSessionsResult>> {
  return schedulingFetch(connection, GENERATE_SESSIONS_PATH, {
    method: "POST",
    json: {},
    signal,
    incomplete: "Sessions were generated, but the response was incomplete.",
    map: parseGenerateSessionsResult,
  });
}

export function resultMessage(
  result: SchedulingResult<unknown>,
  fallback: string,
): string {
  if (result.kind === "unavailable") return API_UNAVAILABLE_MESSAGE;
  if (result.kind === "error") return result.error;
  return fallback;
}
