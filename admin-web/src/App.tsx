import { Dashboard } from "./Dashboard";
import { request } from "./api";
import { useEffect, useState, type SubmitEvent } from "react";

type Session = { role: "super_admin" | "support" | "content"; expiresAt: string };
const names = { super_admin: "Super admin", support: "Support", content: "Content" };

async function readSession(response: Response): Promise<Session> {
  const value = (await response.json()) as Session;
  if (!Object.hasOwn(names, value.role) || !(Date.parse(value.expiresAt) > Date.now())) {
    throw new Error("Invalid session");
  }
  return value;
}

const unavailable = "Cannot reach the admin service. Check your connection and try again.";
const expired = "Your session ended. Sign in again.";

export function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [busy, setBusy] = useState(true);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let live = true;
    async function restore() {
      try {
        const response = await request("session");
        if (response.status === 401) return;
        if (!response.ok) throw new Error();
        const current = await readSession(response);
        if (live) setSession(current);
      } catch {
        if (live) setMessage(unavailable);
      } finally {
        if (live) setBusy(false);
      }
    }
    void restore();
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (!session) return;
    const end = Date.parse(session.expiresAt);
    function check() {
      if (Date.now() >= end) {
        setSession(null);
        setMessage(expired);
      }
    }
    const timer = window.setTimeout(check, Math.max(0, end - Date.now()) + 5);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [session]);

  async function login(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    form.reset();
    setBusy(true);
    setMessage("");
    try {
      const response = await request("login", Object.fromEntries(data));
      if (response.ok) setSession(await readSession(response));
      else if (response.status === 429) setMessage("Too many attempts. Wait a minute and try again.");
      else if (response.status >= 500) setMessage(unavailable);
      else setMessage("Sign-in failed. Check your credentials, network and current code.");
    } catch {
      setMessage(unavailable);
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    setBusy(true);
    try {
      const response = await request("logout", {});
      if (!response.ok && response.status !== 401) throw new Error();
      setSession(null);
      setMessage("");
    } catch {
      setMessage("Sign-out could not be confirmed. Please retry before leaving this device.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className={session ? "shell workspace" : "shell"}>
      <header>
        <div className="brand">
          <span className="mark" aria-hidden="true">
            <svg
              width="26"
              height="26"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
            >
              <path d="M12 2 3.5 5.5V11c0 5 4 9 8.5 11 4.5-2 8.5-6 8.5-11V5.5Z" />
              <path d="m8 12 2.5 2.5L16 9" />
            </svg>
          </span>
          <h1>PayPlan Admin</h1>
        </div>
        {session && (
          <div className="identity">
            <span aria-hidden="true">{names[session.role].slice(0, 1)}</span>
            <div>
              <strong>{names[session.role]}</strong>
              <small>
                Session ends at{" "}
                {new Date(session.expiresAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
              </small>
            </div>
          </div>
        )}
        {session && (
          <button
            className="secondary"
            disabled={busy}
            onClick={() => {
              void logout();
            }}
          >
            Sign out
          </button>
        )}
      </header>
      <section>
        {message && <p role="alert">{message}</p>}
        {session ? (
          <Dashboard
            role={session.role}
            onExpired={() => {
              setSession(null);
              setMessage(expired);
            }}
          />
        ) : (
          <>
            <h2>Sign in</h2>
            <p>Use your administrator account and authenticator app.</p>
            <form
              onSubmit={(event) => {
                void login(event);
              }}
            >
              <label>
                Work email
                <input name="email" autoComplete="username" type="email" maxLength={320} required />
              </label>
              <label>
                Password
                <input name="password" autoComplete="current-password" type="password" required />
              </label>
              <label>
                Authenticator code
                <input
                  name="code"
                  placeholder="6 digits"
                  autoComplete="one-time-code"
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  required
                />
              </label>
              <button type="submit" disabled={busy}>
                {busy ? "Checking access…" : "Sign in"}
              </button>
            </form>
          </>
        )}
      </section>
      {!session && <footer>No user money data is ever shown here.</footer>}
    </main>
  );
}
