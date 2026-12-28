import { adminFetch } from "./admin-api.ts";
import { hasFromLoginFlag, redirectToLogin } from "./login-url.ts";
import {
  API_UNAVAILABLE_MESSAGE,
  GENERATE_SESSIONS_PATH,
  attendanceReportPath,
  bookingActionPath,
  isUnavailableStatus,
  parseAttendanceParticipantRow,
  parseAttendanceReport,
  parseAttendanceSessionRow,
  parseCancelResult,
  parseCheckInResult,
  parseClassCredits,
  parseCreditAdjustResult,
  parseGenerateSessionsResult,
  parseScheduledSession,
  parseSessionBooking,
  parseSessionContent,
  parseSessionContentList,
  parseSessionRoster,
  participantCreditsAdjustPath,
  participantCreditsPath,
  participantReportPath,
  schedulingErrorMessage,
  sessionBookingsPath,
  sessionContentListQuery,
  sessionContentPath,
  sessionDetailPath,
  type AttendanceParticipantRow,
  type AttendanceReport,
  type AttendanceSessionRow,
  type CancelResult,
  type CheckInResult,
  type ClassCredits,
  type CreditAdjustResult,
  type GenerateSessionsResult,
  type ScheduledSession,
  type SchedulingResult,
  type SessionBooking,
  type SessionContent,
  type SessionRoster,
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
    missingError?: string;
    missingValue?: T;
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
    if (
      options.missingError &&
      status === 404 &&
      payload?.error === options.missingError &&
      options.missingValue !== undefined
    ) {
      return { kind: "ok", value: options.missingValue };
    }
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

export async function readSessionRoster(
  connection: Connection,
  sessionId: string,
  signal?: AbortSignal,
): Promise<SchedulingResult<SessionRoster>> {
  return schedulingFetch(connection, `${sessionBookingsPath(sessionId)}?limit=200`, {
    signal,
    incomplete: "The roster response was incomplete.",
    map: parseSessionRoster,
  });
}

export async function bookSession(
  connection: Connection,
  sessionId: string,
  body: { participant_id: string; override?: boolean },
  signal?: AbortSignal,
): Promise<SchedulingResult<SessionBooking>> {
  return schedulingFetch(connection, sessionBookingsPath(sessionId), {
    method: "POST",
    json: {
      participant_id: body.participant_id,
      override: body.override === true,
    },
    signal,
    incomplete: "The booking was created, but the response was incomplete.",
    map: (data) => parseSessionBooking(asRecord(data)?.booking),
  });
}

export async function cancelBooking(
  connection: Connection,
  bookingId: string,
  signal?: AbortSignal,
): Promise<SchedulingResult<CancelResult>> {
  return schedulingFetch(connection, bookingActionPath(bookingId, "cancel"), {
    method: "POST",
    json: {},
    signal,
    incomplete: "The booking was cancelled, but the response was incomplete.",
    map: parseCancelResult,
  });
}

export async function checkInBooking(
  connection: Connection,
  bookingId: string,
  signal?: AbortSignal,
): Promise<SchedulingResult<CheckInResult>> {
  return schedulingFetch(connection, bookingActionPath(bookingId, "check-in"), {
    method: "POST",
    json: {},
    signal,
    incomplete: "Check-in was recorded, but the response was incomplete.",
    map: parseCheckInResult,
  });
}

export async function markBookingNoShow(
  connection: Connection,
  bookingId: string,
  signal?: AbortSignal,
): Promise<SchedulingResult<SessionBooking>> {
  return schedulingFetch(connection, bookingActionPath(bookingId, "no-show"), {
    method: "POST",
    json: {},
    signal,
    incomplete: "No-show was recorded, but the response was incomplete.",
    map: (data) => parseSessionBooking(asRecord(data)?.booking),
  });
}

export async function readParticipantCredits(
  connection: Connection,
  participantId: string,
  options: { sessionId?: string; weekStart?: string } = {},
  signal?: AbortSignal,
): Promise<SchedulingResult<ClassCredits>> {
  return schedulingFetch(
    connection,
    participantCreditsPath(participantId, options),
    {
      signal,
      incomplete: "The credit snapshot was incomplete.",
      map: parseClassCredits,
    },
  );
}

export async function adjustParticipantCredits(
  connection: Connection,
  participantId: string,
  body: { quantity: number; reason: string; week_start?: string },
  signal?: AbortSignal,
): Promise<SchedulingResult<CreditAdjustResult>> {
  return schedulingFetch(
    connection,
    participantCreditsAdjustPath(participantId),
    {
      method: "POST",
      json: body,
      signal,
      incomplete: "The credit adjustment response was incomplete.",
      map: parseCreditAdjustResult,
    },
  );
}

export async function readAttendanceReport(
  connection: Connection,
  from: string,
  to: string,
  signal?: AbortSignal,
): Promise<SchedulingResult<AttendanceReport<AttendanceSessionRow>>> {
  return schedulingFetch(connection, attendanceReportPath(from, to), {
    signal,
    incomplete: "The attendance report was incomplete.",
    map: (data) => parseAttendanceReport(data, parseAttendanceSessionRow),
  });
}

export async function readSessionContent(
  connection: Connection,
  sessionId: string,
  signal?: AbortSignal,
): Promise<SchedulingResult<SessionContent | null>> {
  return schedulingFetch(connection, sessionContentPath(sessionId), {
    signal,
    incomplete: "The session notes response was incomplete.",
    missingError: "content_not_found",
    missingValue: null,
    map: (data) => parseSessionContent(asRecord(data)?.content),
  });
}

export async function listSessionContent(
  connection: Connection,
  sessionId: string,
  signal?: AbortSignal,
): Promise<SchedulingResult<SessionContent[]>> {
  return schedulingFetch(connection, sessionContentListQuery(sessionId), {
    signal,
    incomplete: "The session notes list was incomplete.",
    map: parseSessionContentList,
  });
}

export async function createSessionContent(
  connection: Connection,
  sessionId: string,
  body: { notes: string; visibility?: "staff" | "members" | "public" },
  signal?: AbortSignal,
): Promise<SchedulingResult<SessionContent>> {
  return schedulingFetch(connection, sessionContentPath(sessionId), {
    method: "POST",
    json: {
      notes: body.notes,
      visibility: body.visibility ?? "staff",
    },
    signal,
    incomplete: "Notes were saved, but the response was incomplete.",
    map: (data) => parseSessionContent(asRecord(data)?.content),
  });
}

export async function updateSessionContent(
  connection: Connection,
  sessionId: string,
  body: { notes: string | null },
  signal?: AbortSignal,
): Promise<SchedulingResult<SessionContent>> {
  return schedulingFetch(connection, sessionContentPath(sessionId), {
    method: "PATCH",
    json: body,
    signal,
    incomplete: "Notes were updated, but the response was incomplete.",
    map: (data) => parseSessionContent(asRecord(data)?.content),
  });
}

export async function readParticipantAttendanceReport(
  connection: Connection,
  from: string,
  to: string,
  signal?: AbortSignal,
): Promise<SchedulingResult<AttendanceReport<AttendanceParticipantRow>>> {
  return schedulingFetch(connection, participantReportPath(from, to), {
    signal,
    incomplete: "The participant attendance report was incomplete.",
    map: (data) => parseAttendanceReport(data, parseAttendanceParticipantRow),
  });
}
