import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getDefaultApiBase } from "@/lib/admin-api";
import { authMe, decideSessionBootstrap, signOut } from "@/lib/auth-api";
import {
  buildLoginRedirectUrl,
  getDefaultLoginUrl,
  hasFromLoginFlag,
} from "@/lib/login-url";
import { readAdmin } from "@/lib/operator-api";
import {
  localDate,
  type Account,
  type Participant,
  type Session,
  type Staff,
} from "@/lib/operator";
import { ParticipantLookup, Waivers } from "@/components/operator/People";
import { Today } from "@/components/operator/Today";
import { Classes } from "@/components/operator/Classes";
import { Billing } from "@/components/operator/Billing";
import { Enrollment } from "@/components/operator/Enrollment";
import { More } from "@/components/operator/Reports";
import type { Connection } from "@/components/operator/shared";
import {
  RECEIPTS_PRODUCTION_URL,
  WAIVER_VIEWER_PRODUCTION_URL,
  resolveToolLink,
} from "@/lib/tool-links";

const destinations = [
  "Today",
  "People",
  "Enrollment",
  "Billing",
  "Classes",
  "More",
] as const;
type Destination = (typeof destinations)[number];
const navSymbols: Record<Destination, string> = {
  Today: "◷",
  People: "◎",
  Enrollment: "＋",
  Billing: "$",
  Classes: "▦",
  More: "⋯",
};
const navCopy: Record<Destination, string> = {
  Today: "Start with the person in front of you.",
  People: "Find the right person and their linked payer.",
  Enrollment: "Placeholder people and subscription enrollment.",
  Billing: "Record a payment or add a charge.",
  Classes: "Scheduled sessions, seat counts, and 4-week generation.",
  More: "Reports and the tools behind the desk.",
};
const fromHash = (): Destination =>
  destinations.find((d) => `#${d.toLowerCase()}` === window.location.hash) ||
  "Today";

export default function App() {
  const [apiBase, setApiBase] = useState(getDefaultApiBase);
  const [draftKey, setDraftKey] = useState("");
  const [bootstrap, setBootstrap] = useState<"checking" | "legacy" | "error">(
    "checking",
  );
  const [bootstrapError, setBootstrapError] = useState("");
  const [signOutError, setSignOutError] = useState("");
  const [session, setSession] = useState<
    | { mode: "legacy"; key: string; staff: Staff }
    | { mode: "session"; key: ""; staff: Staff }
    | null
  >(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const loginAbort = useRef<AbortController | null>(null);
  useEffect(() => {
    const lock = () => {
      loginAbort.current?.abort();
      setSession(null);
      setDraftKey("");
      setLoading(false);
      setError("Session expired. Unlock to continue.");
    };
    window.addEventListener("operator-session-expired", lock);
    return () => {
      window.removeEventListener("operator-session-expired", lock);
      loginAbort.current?.abort();
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const me = await authMe(apiBase, controller.signal);
        if (controller.signal.aborted) return;
        const decision = decideSessionBootstrap(me.ok ? 200 : me.status, {
          fromLogin: hasFromLoginFlag(window.location.href),
        });
        if (decision.kind === "authenticated") {
          const data = await readAdmin<{ staff: Staff }>(
            apiBase,
            "",
            "/api/admin/auth/me",
            controller.signal,
          );
          if (controller.signal.aborted) return;
          if (
            !data.staff ||
            !["owner", "finance", "front_desk"].includes(data.staff.role)
          ) {
            throw new Error("The API did not return a supported staff identity.");
          }
          setSession({ mode: "session", key: "", staff: data.staff });
          return;
        }
        if (decision.kind === "legacy") {
          setBootstrap("legacy");
          return;
        }
        if (decision.kind === "loop-blocked") {
          setBootstrapError(decision.message);
          setBootstrap("error");
          return;
        }
        const loginUrl = buildLoginRedirectUrl(
          getDefaultLoginUrl(),
          window.location.href,
        );
        window.location.assign(loginUrl);
      } catch (caught) {
        if (hasFromLoginFlag(window.location.href)) {
          setBootstrapError(
            caught instanceof Error
              ? caught.message
              : "Signed in, but this app could not load your session. Try signing in again.",
          );
          setBootstrap("error");
          return;
        }
        setBootstrap("legacy");
      }
    })();
    return () => controller.abort();
  }, [apiBase]);
  async function unlock(event: FormEvent) {
    event.preventDefault();
    if (loading || !draftKey.trim()) return;
    const key = draftKey.trim();
    const controller = new AbortController();
    loginAbort.current = controller;
    setLoading(true);
    setError("");
    try {
      const data = await readAdmin<{ staff: Staff }>(
        apiBase,
        key,
        "/api/admin/auth/me",
        controller.signal,
      );
      if (
        !data.staff ||
        !["owner", "finance", "front_desk"].includes(data.staff.role)
      )
        throw new Error("The API did not return a supported staff identity.");
      if (!controller.signal.aborted) {
        setSession({ mode: "legacy", key, staff: data.staff });
        setDraftKey("");
      }
    } catch (e) {
      if (!controller.signal.aborted)
        setError(e instanceof Error ? e.message : "Unable to unlock.");
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }
  if (!session && bootstrap === "checking")
    return (
      <main className="unlock-page">
        <div className="unlock-card">
          <p className="brand-mark">TEMPLE / UNDERGROUND</p>
          <h1>Operator workspace</h1>
          <p className="muted">Checking session…</p>
        </div>
      </main>
    );
  if (!session && bootstrap === "error")
    return (
      <main className="unlock-page">
        <div className="unlock-card">
          <p className="brand-mark">TEMPLE / UNDERGROUND</p>
          <h1>Operator workspace</h1>
          <p role="alert" className="error-message">
            {bootstrapError}
          </p>
          <p>
            <a href={getDefaultLoginUrl()}>Back to sign in</a>
          </p>
        </div>
      </main>
    );
  if (!session)
    return (
      <main className="unlock-page">
        <div className="unlock-card">
          <p className="brand-mark">TEMPLE / UNDERGROUND</p>
          <h1>Operator workspace</h1>
          <p className="muted">
            People, classes and payer context, within reach.
          </p>
          <form onSubmit={unlock} className="stack">
            <label htmlFor="api-base">API base</label>
            <Input
              id="api-base"
              type="url"
              required
              value={apiBase}
              onChange={(e) => setApiBase(e.target.value)}
              disabled={loading}
            />
            <label htmlFor="staff-key">Staff key</label>
            <Input
              id="staff-key"
              type="password"
              autoComplete="off"
              required
              value={draftKey}
              onChange={(e) => setDraftKey(e.target.value)}
              disabled={loading}
              aria-describedby="key-help"
            />
            <p id="key-help" className="muted text-sm">
              Your key stays in memory and clears on lock or reload. Use your
              personal staff key, or the existing trusted operator key.
            </p>
            <Button disabled={loading || !draftKey.trim()}>
              {loading ? "Checking identity…" : "Unlock workspace"}
            </Button>
            {error && (
              <p role="alert" className="error-message">
                {error}
              </p>
            )}
          </form>
          <p className="release-note">
            Interim release · lookup and read-only operations
          </p>
        </div>
      </main>
    );
  return (
    <Workspace
      connection={{ apiBase, adminKey: session.key }}
      staff={session.staff}
      authMode={session.mode}
      onLock={() => {
        setSession(null);
        setDraftKey("");
        setError("");
      }}
      signOutError={signOutError}
      onSignOut={async () => {
        setSignOutError("");
        const result = await signOut(apiBase);
        if (!result.ok) {
          setSignOutError(result.message);
          return;
        }
        window.location.assign(getDefaultLoginUrl());
      }}
    />
  );
}

function Workspace({
  connection,
  staff,
  authMode,
  signOutError,
  onLock,
  onSignOut,
}: {
  connection: Connection;
  staff: Staff;
  authMode: "legacy" | "session";
  signOutError: string;
  onLock: () => void;
  onSignOut: () => void | Promise<void>;
}) {
  const [nav, setNav] = useState<Destination>(fromHash);
  const [visited, setVisited] = useState<Destination[]>([fromHash()]);
  const [query, setQuery] = useState("");
  const [participant, setParticipant] = useState<Participant | null>(null);
  const [payer, setPayer] = useState<Account | null>(null);
  const [today, setToday] = useState(localDate);
  const [day, setDay] = useState(today);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [classSession, setClassSession] = useState<Session | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const scrollPositions = useRef<Partial<Record<Destination, number>>>({});
  const previous = useRef(nav);
  const receiptsUrl = import.meta.env.DEV
    ? resolveToolLink(
        import.meta.env.VITE_RECEIPTS_APP_URL,
        "http://localhost:5176",
        true,
      )
    : resolveToolLink(
        import.meta.env.VITE_RECEIPTS_APP_URL,
        RECEIPTS_PRODUCTION_URL,
        false,
      );
  const viewerUrl = import.meta.env.DEV
    ? resolveToolLink(
        import.meta.env.VITE_WAIVER_VIEWER_APP_URL,
        "http://localhost:5177",
        true,
      )
    : resolveToolLink(
        import.meta.env.VITE_WAIVER_VIEWER_APP_URL,
        WAIVER_VIEWER_PRODUCTION_URL,
        false,
      );
  useEffect(() => {
    const timer = setInterval(() => setToday(localDate()), 60000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    const change = () => {
      if (
        destinations.some(
          (d) => `#${d.toLowerCase()}` === window.location.hash,
        ) ||
        !window.location.hash
      )
        setNav(fromHash());
    };
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, []);
  useEffect(() => {
    setVisited((v) => (v.includes(nav) ? v : [...v, nav]));
    if (previous.current !== nav) {
      heading.current?.focus({ preventScroll: true });
      window.scrollTo(0, scrollPositions.current[nav] || 0);
      previous.current = nav;
    }
  }, [nav]);
  const go = (next: Destination) => {
    scrollPositions.current[nav] = window.scrollY;
    window.location.hash = next.toLowerCase();
    setNav(next);
  };
  const navLink = (name: Destination, compact = false) => (
    <a
      key={name}
      href={`#${name.toLowerCase()}`}
      aria-label={name}
      aria-current={nav === name ? "page" : undefined}
      onClick={(e) => {
        e.preventDefault();
        go(name);
      }}
    >
      <span className="nav-symbol" aria-hidden="true">
        {navSymbols[name]}
      </span>
      {compact && name === "Enrollment" ? "Enroll" : name}
    </a>
  );
  return (
    <div className="operator-shell">
      <a href="#workspace-main" className="skip-link">
        Skip to workspace
      </a>
      <aside className="operator-rail">
        <a
          href="#today"
          className="brand-mark"
          onClick={(e) => {
            e.preventDefault();
            go("Today");
          }}
        >
          TEMPLE
          <br />
          UNDERGROUND
        </a>
        <p className="rail-caption">OPERATOR WORKSPACE</p>
        <nav aria-label="Main navigation">
          {destinations.map((name) => navLink(name))}
        </nav>
        <p className="rail-foot">
          LOOK UP.
          <br />
          UNDERSTAND.
          <br />
          ACT WITH CARE.
        </p>
      </aside>
      <div className="operator-body">
        <header className="workspace-header">
          <div>
            <p className="brand-mobile">TEMPLE / UNDERGROUND</p>
            <p className="staff-identity">
              {staff.display_name}{" "}
              <span className="role-badge">{staff.role.replace("_", " ")}</span>
            </p>
          </div>
          <div className="actions">
            <a
              className="mobile-more"
              href="#more"
              aria-current={nav === "More" ? "page" : undefined}
              onClick={(e) => {
                e.preventDefault();
                go("More");
              }}
            >
              More
            </a>
            <Button
              variant="outline"
              onClick={() => {
                if (authMode === "session") void onSignOut();
                else onLock();
              }}
            >
              {authMode === "session" ? "Sign out" : "Lock"}
            </Button>
          </div>
          {signOutError ? (
            <p role="alert" className="error-message">
              {signOutError}
            </p>
          ) : null}
        </header>
        <main id="workspace-main" className="workspace-main" tabIndex={-1}>
          <div className="page-heading" hidden={nav === "Billing"}>
            <div>
              <p className="eyebrow">
                {nav === "Today" ? today : "TEMPLE UNDERGROUND"}
              </p>
              <h1 tabIndex={-1} ref={heading}>
                {nav === "Today" ? "At the desk" : nav}
              </h1>
              <p className="muted">{navCopy[nav]}</p>
            </div>
            <span className="release-badge">
              {nav === "Enrollment"
                ? "Writes when the API is available"
                : nav === "Classes"
                  ? "Sessions from the live schedule"
                  : "Read-only interim release"}
            </span>
          </div>
          {nav === "People" && (
            <ParticipantLookup
              connection={connection}
              query={query}
              setQuery={setQuery}
              selected={participant}
              onSelect={(p) => {
                setParticipant(p);
                setPayer(null);
              }}
              onPayer={(account) => {
                setPayer(account);
                go("Billing");
              }}
            />
          )}
          {visited.includes("Today") && (
            <div hidden={nav !== "Today"}>
              <Today
                connection={connection}
                today={today}
                month={month}
                setMonth={setMonth}
                onPerson={(name) => {
                  setQuery(name);
                  go("People");
                }}
                onClass={(session) => {
                  setClassSession(session);
                  setDay(localDate(new Date(session.starts_at)));
                  go("Classes");
                }}
              />
            </div>
          )}
          {visited.includes("People") && (
            <div hidden={nav !== "People"}>
              <Waivers connection={connection} selected={participant} />
            </div>
          )}
          {visited.includes("Enrollment") && (
            <div hidden={nav !== "Enrollment"}>
              <Enrollment connection={connection} />
            </div>
          )}
          {visited.includes("Billing") && (
            <div hidden={nav !== "Billing"} className="billing-workspace">
              <Billing
                connection={connection}
                staff={staff}
                payer={payer}
                receiptsUrl={receiptsUrl}
                onNavigate={(name) => go(name)}
              />
            </div>
          )}
          {visited.includes("Classes") && (
            <div hidden={nav !== "Classes"}>
              <Classes
                connection={connection}
                staff={staff}
                day={day}
                setDay={setDay}
                session={classSession}
                setSession={setClassSession}
              />
            </div>
          )}
          {visited.includes("More") && (
            <div hidden={nav !== "More"}>
              <More
                connection={connection}
                receiptsUrl={receiptsUrl}
                viewerUrl={viewerUrl}
              />
            </div>
          )}
        </main>
      </div>
      <nav className="bottom-nav" aria-label="Mobile navigation">
        {destinations.slice(0, 5).map((name) => navLink(name, true))}
      </nav>
    </div>
  );
}
