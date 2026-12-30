import { Accounts, type Account } from "./Accounts";
import { useRef, useEffect, useEffectEvent, useState, type ReactNode } from "react";
import { request } from "./api";

type Props = {
  role: "super_admin" | "support" | "content";
  onExpired: () => void;
};
const labels = {
  overview: "Overview",
  users: "Accounts",
  tickets: "Support",
  requests: "Deletion requests",
  content: "Content",
  flags: "Feature flags",
  billing: "Subscriptions",
  storage: "Cloud storage",
  health: "System health",
  audit: "Audit log",
};
type Page = keyof typeof labels;
const pages: Record<Props["role"], Page[]> = {
  super_admin: [
    "overview",
    "users",
    "tickets",
    "requests",
    "content",
    "flags",
    "billing",
    "storage",
    "health",
    "audit",
  ],
  support: ["users", "tickets", "requests"],
  content: ["content"],
};
const icons: Record<Page, string> = {
  overview: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  users: "M15 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM3 21a8 7 0 0 1 16 0 M18 5q5 3 0 6",
  tickets: "M4 4h16v13h-9l-6 4v-4H4z M8 9h8 M8 12h4",
  requests: "M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7",
  content: "M4 3h11l5 5v13H4zM14 3v6h6M8 13h8M8 17h5",
  flags: "M5 22V3m0 1q4-2 8 0t7 0v10q-3 2-7 0t-8 0",
  billing: "M3 5h18v14H3zM3 10h18M7 15h3",
  storage: "M6 19a5 5 0 0 1 0-10 7 7 0 0 1 13 2 4 4 0 0 1-1 8Z",
  health: "M2 12h5l3-9 4 18 3-9h5",
  audit: "M3 12a9 9 0 1 0 3-7L3 8M3 3v5h5M12 7v5l4 2",
};
type Overview = {
  accounts: number;
  blocked: number;
  seen: number;
  tickets: number;
  pending: number;
  days: { day: string; count: number }[];
};
type Health = { at: string; failed: number; overdue: number; denied: number; sessions: number };
type Ticket = {
  id: string;
  userId: string | null;
  category: string;
  state: string;
  mine: boolean;
  at: string;
};
type Removal = { id: string; status: string; due: string; completed: string | null; at: string };
type Entry = {
  id: string;
  name: string;
  locale: string;
  body: string;
  kind: string;
  published: string | null;
  revision: number;
};
type Event = {
  at: string;
  actorId: string | null;
  targetId: string | null;
  source: string | null;
  action: string;
  outcome: string;
};
type Data = {
  overview: Overview;
  health: Health;
  tickets: Ticket[];
  requests: Removal[];
  content: Entry[];
  flags: Entry[];
  audit: Event[];
};
type Action = { action: string; body: object; title: string; detail: string };
const textValue = (value: unknown) => (typeof value === "string" ? value : "");
const date = (value: string | null) => (value ? new Date(value).toLocaleString() : "—");
const short = (id: string | null) => id?.slice(0, 8) ?? "—";

function Glyph({ icon }: { icon: Page | "seen" | "blocked" | "refresh" }) {
  const paths = {
    ...icons,
    seen: "M2 12h5l3-8 4 16 3-8h5",
    blocked: "M4 12a8 8 0 1 0 16 0 8 8 0 0 0-16 0M6.5 6.5l11 11",
    refresh: "M20 10a8 8 0 1 0-1 6M20 4v6h-6",
  };
  return (
    <svg
      width="21"
      height="21"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[icon]} />
    </svg>
  );
}

export function Dashboard(props: Props) {
  const [page, setPage] = useState<Page>(pages[props.role][0] ?? "overview");
  return (
    <div className="console">
      <aside>
        <span className="nav-title">Workspace</span>
        <nav aria-label="Administration">
          {pages[props.role].map((p) => (
            <button
              key={p}
              aria-current={page === p ? "page" : undefined}
              onClick={() => {
                setPage(p);
              }}
            >
              <Glyph icon={p} />
              {p === "audit" ? "View audit log" : labels[p]}
            </button>
          ))}
        </nav>
        <small>Financial data stays private</small>
      </aside>
      <Panel key={page} page={page} {...props} go={setPage} />
    </div>
  );
}

function Panel({ page, role, onExpired, go }: Props & { page: Page; go: (page: Page) => void }) {
  const [data, setData] = useState<Partial<Data>>({});
  const [account, setAccount] = useState<Account | null>(null);
  const remote = page !== "users" && page !== "storage" && page !== "billing";
  const [busy, setBusy] = useState(remote);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pending, setPending] = useState<Action | null>(null);
  const [edit, setEdit] = useState<Entry | null>(null);
  const [offset, setOffset] = useState(0);
  const [version, setVersion] = useState(0);
  const panel = useRef<HTMLElement>(null);
  const admin = role === "super_admin";
  async function run(action?: string, body?: object, start = offset) {
    setBusy(true);
    setError("");
    setNotice("");
    setPending(null);

    async function get(path: string, input?: object) {
      const res = await request(path, input);

      if (res.status === 401 || res.status === 403) {
        onExpired();
        throw new Error();
      }
      if (!res.ok) throw new Error(String(res.status));
      return (await res.json()) as unknown;
    }
    try {
      if (action) {
        const value = await get(action, body);
        if (["block", "unblock", "force-logout"].includes(action))
          setAccount((previous) => (previous ? { ...previous, ...(value as Omit<Account, "email">) } : null));
        setNotice(
          action === "open"
            ? "Ticket created. View it in Support."
            : action === "retry"
            ? "Queued for the deletion worker."
            : "Change saved."
        );
        setEdit(null);
        setVersion((v) => v + 1);
      }
      if (remote) {
        const value = await get(start ? page + "?offset=" + String(start) : page);
        setOffset(start);
        setData({ [page]: value });
      }
    } catch (e) {
      const code = e instanceof Error ? e.message : "";
      const errors: Record<string, string> = {
        "404": "Account not found.",
        "409": "Already exists or changed. Refresh before retrying.",
        "422": "Check the ID, name and field values.",
        "429": "Request limit reached. Try again in a minute.",
      };
      setError(errors[code] ?? "Service unavailable. Refresh to verify the current state.");
      if (action && action !== "open") setAccount(null);
      if (remote) setData({});
    } finally {
      setBusy(false);
    }
  }
  const expire = useEffectEvent(onExpired);
  useEffect(() => {
    if (!remote) return;
    const ctrl = new AbortController();
    async function load() {
      try {
        const res = await request(page, undefined, ctrl.signal);
        ctrl.signal.throwIfAborted();
        if (res.status === 401 || res.status === 403) {
          expire();
          return;
        }
        if (!res.ok) throw new Error();
        const value: unknown = await res.json();
        if (!ctrl.signal.aborted) setData({ [page]: value });
      } catch {
        if (!ctrl.signal.aborted) setError("Unable to load this view. Refresh to retry.");
      } finally {
        if (!ctrl.signal.aborted) setBusy(false);
      }
    }
    void load();
    return () => {
      ctrl.abort();
    };
  }, [page, remote]);
  function ask(action: string, body: object, title: string, detail: string) {
    setPending({ action, body: { ...body, confirm: action }, title, detail });
    setNotice("");
    setError("");
  }
  const overview = data.overview;
  const health = data.health;
  const flags = page === "flags";
  const queue = data.tickets ?? data.requests;
  const entries = flags ? data.flags : data.content;
  return (
    <article ref={panel} aria-busy={busy}>
      <div className="bar">
        <div>
          <h2>{labels[page]}</h2>
          {page === "users" && (
            <p>Select an email for account details and actions. Directory access is audited.</p>
          )}
          {page === "overview" && <p>Account activity and support requests</p>}
        </div>
        {remote && (
          <button
            className="secondary"
            disabled={busy}
            onClick={() => {
              setEdit(null);
              setPending(null);
              void run();
            }}
          >
            <Glyph icon="refresh" /> {page === "audit" ? "Refresh audit log" : "Refresh"}
          </button>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {busy && <p role="status">Working…</p>}
      {pending && (
        <div className="confirm" role="alertdialog" aria-label={pending.title}>
          <h3>{pending.title}</h3>
          <p>{pending.detail}</p>
          <div className="row">
            <button
              onClick={() => {
                void run(pending.action, pending.body);
              }}
            >
              Confirm
            </button>
            <button
              className="secondary"
              onClick={() => {
                setPending(null);
              }}
            >
              Cancel
            </button>
          </div>
        </div>
      )}
      <fieldset disabled={busy || !!pending}>
        {overview && (
          <>
            <Metrics
              items={[
                ["Accounts", overview.accounts],
                ["Users seen · 24h", overview.seen],
                ["Blocked", overview.blocked],
              ]}
            />
            <div className="split">
              <div className="card">
                <h3>New accounts still on file</h3>
                <p>Last 7 days · UTC</p>
                <div className="chart">
                  {overview.days.map((d) => (
                    <div key={d.day} title={d.day + " · " + String(d.count)}>
                      <strong>{d.count}</strong>
                      <i
                        style={{
                          height:
                            String((72 * d.count) / Math.max(1, ...overview.days.map((x) => x.count))) + "%",
                        }}
                      />
                      <small>
                        {new Date(d.day + "T00:00:00Z").toLocaleDateString("en", {
                          weekday: "short",
                          timeZone: "UTC",
                        })}
                      </small>
                    </div>
                  ))}
                </div>
              </div>
              <div className="card">
                <h3>Work queue</h3>
                <p>Requests and system checks</p>
                <button
                  className="link"
                  onClick={() => {
                    go("tickets");
                  }}
                >
                  <Glyph icon="tickets" />
                  Unresolved tickets <b>{overview.tickets} →</b>
                </button>
                <button
                  className="link"
                  onClick={() => {
                    go("requests");
                  }}
                >
                  <Glyph icon="requests" />
                  Pending deletions <b>{overview.pending} →</b>
                </button>
                <button
                  className="link"
                  onClick={() => {
                    go("health");
                  }}
                >
                  <Glyph icon="health" />
                  System health <b>→</b>
                </button>
              </div>
            </div>
          </>
        )}
        {page === "users" && (
          <>
            {account && (
              <div className="card">
                <div className="bar">
                  <h3>{account.email}</h3>
                  <button
                    className="secondary"
                    onClick={() => {
                      setAccount(null);
                    }}
                  >
                    Close details
                  </button>
                </div>
                <span className="tag">{account.status}</span>
                <div>{account.id}</div>
                <p>
                  {account.verified ? "Verified" : "Unverified"} · Created {date(account.created)}
                  <br />
                  App {account.version ?? "—"} · Last seen {date(account.seen)} · {account.sessions} active
                  sessions
                </p>
                {admin && (
                  <div className="row">
                    {(account.status === "active" ? ["block", "force-logout"] : ["unblock"]).map((a) => {
                      const title =
                        a === "force-logout"
                          ? "Force logout"
                          : a === "block"
                          ? "Block account"
                          : "Unblock account";
                      return (
                        <button
                          key={a}
                          className={a === "block" ? "danger" : "secondary"}
                          onClick={() => {
                            ask(
                              a,
                              { id: account.id },
                              title,
                              account.id +
                                " · " +
                                (a === "unblock"
                                  ? "Allows new sign-ins. Old sessions stay revoked."
                                  : "Ends every session on this account.")
                            );
                          }}
                        >
                          {title}
                        </button>
                      );
                    })}
                  </div>
                )}
                <form
                  className="search"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const kind = textValue(new FormData(e.currentTarget).get("kind"));
                    ask("open", { id: account.id, kind }, "Open ticket", kind + " · " + account.id);
                  }}
                >
                  <label>
                    Support category
                    <select name="kind">
                      {["access", "backup", "subscription", "privacy", "feedback"].map((k) => (
                        <option key={k}>{k}</option>
                      ))}
                    </select>
                  </label>
                  <button>Open ticket</button>
                </form>
              </div>
            )}
            <Accounts
              revision={version}
              onExpired={onExpired}
              onSelect={(selected) => {
                setAccount(selected);
                setError("");
                setNotice("");
                if (selected && panel.current) panel.current.scrollTop = 0;
              }}
            />
          </>
        )}
        {data.tickets && (
          <>
            <p>Open tickets from Accounts. Claim a ticket before resolving it.</p>
            <Table
              titles={["Case", "Account ID", "Category", "State", "Updated", "Action"]}
              rows={data.tickets.slice(0, 50).map((t) => [
                short(t.id),
                t.userId ?? "Removed",
                t.category,
                t.state,
                date(t.at),
                t.state === "open" ? (
                  <button
                    onClick={() => {
                      ask("claim", { id: t.id }, "Claim case", t.id);
                    }}
                  >
                    Claim
                  </button>
                ) : t.mine && t.state === "assigned" ? (
                  <button
                    onClick={() => {
                      ask("resolve", { id: t.id }, "Resolve case", t.id);
                    }}
                  >
                    Resolve
                  </button>
                ) : (
                  "—"
                ),
              ])}
            />
          </>
        )}
        {data.requests && (
          <>
            <p>Deletion requires a verified user request. Retry only requeues failed cleanup.</p>
            <Table
              titles={["Request ID", "Received", "Due", "Status", "Completed", "Action"]}
              rows={data.requests.slice(0, 50).map((r) => [
                r.id,
                date(r.at),
                date(r.due),
                r.status,
                date(r.completed),
                admin && r.status === "failed" ? (
                  <button
                    onClick={() => {
                      ask("retry", { id: r.id }, "Retry deletion cleanup", r.id);
                    }}
                  >
                    Retry
                  </button>
                ) : (
                  "—"
                ),
              ])}
            />
          </>
        )}
        {queue && (offset > 0 || queue.length > 50) && (
          <div className="row">
            <button
              disabled={!offset}
              onClick={() => {
                void run(undefined, undefined, offset - 50);
              }}
            >
              Previous
            </button>
            <span>Page {offset / 50 + 1}</span>
            <button
              disabled={queue.length <= 50}
              onClick={() => {
                void run(undefined, undefined, offset + 50);
              }}
            >
              Next
            </button>
          </div>
        )}
        {entries && (
          <>
            <p>
              {flags
                ? "Publish a rollout percentage from 0 to 100. Client adoption is pending."
                : "Publish announcements, presets and parser settings to the app feed. Templates and assistant prompts stay internal. Push delivery is not connected."}
            </p>
            <form
              key={(edit?.id ?? "new") + String(version)}
              className="card"
              onSubmit={(e) => {
                e.preventDefault();
                const values = Object.fromEntries(new FormData(e.currentTarget));
                const body = {
                  ...values,
                  ...(edit
                    ? {
                        id: edit.id,
                        revision: edit.revision,
                        kind: edit.kind,
                        name: edit.name,
                        locale: edit.locale,
                      }
                    : {}),
                };
                if (flags)
                  ask(
                    "rollout",
                    body,
                    "Update rollout",
                    textValue(edit?.name ?? values.name) + " · " + textValue(values.body) + "%"
                  );
                else void run("save", body);
              }}
            >
              <h3>
                {edit ? "Edit" : "New"} {flags ? "feature flag" : "draft"}
              </h3>
              <div className="row">
                <label>
                  Key
                  <input
                    name="name"
                    defaultValue={edit?.name}
                    disabled={!!edit}
                    required
                    pattern="[a-z][a-z0-9_\-]{1,47}"
                    placeholder="release_notes"
                  />
                </label>
                {flags ? (
                  <>
                    <input type="hidden" name="kind" value="flag" />
                    <input type="hidden" name="locale" value="en" />
                    <label>
                      Rollout %
                      <input type="number" required min="0" max="100" name="body" defaultValue={edit?.body} />
                    </label>
                  </>
                ) : (
                  <>
                    <label>
                      Type
                      <select name="kind" disabled={!!edit} defaultValue={edit?.kind}>
                        {["announcement", "template", "preset", "parser", "assistant"].map((k) => (
                          <option key={k}>{k}</option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Language
                      <select name="locale" disabled={!!edit} defaultValue={edit?.locale}>
                        <option value="en">English</option>
                        <option value="ml">Malayalam</option>
                      </select>
                    </label>
                  </>
                )}
              </div>
              {!flags && (
                <label>
                  Text
                  <textarea name="body" defaultValue={edit?.body} maxLength={600} required />
                </label>
              )}
              <div className="row">
                <button>{flags ? "Set rollout" : "Save draft"}</button>
                {edit && (
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => {
                      setEdit(null);
                    }}
                  >
                    Cancel edit
                  </button>
                )}
              </div>
            </form>
            {entries.map((entry) => (
              <div className="card" key={entry.id}>
                <span className="tag">
                  {entry.kind} · {entry.locale} · v{entry.revision}
                </span>
                <h3>{entry.name}</h3>
                <p>
                  {entry.body}
                  {flags ? "%" : ""}
                </p>
                {!flags && (
                  <p>
                    {entry.published === null
                      ? "Draft only"
                      : entry.published === entry.body
                      ? "Published"
                      : "Published version · " + entry.published}
                  </p>
                )}
                <div className="row">
                  <button
                    className="secondary"
                    onClick={() => {
                      setEdit(entry);
                    }}
                  >
                    Edit
                  </button>
                  {!flags && entry.published !== entry.body && (
                    <button
                      onClick={() => {
                        ask(
                          "publish",
                          { id: entry.id, revision: entry.revision },
                          "Publish " + entry.name,
                          entry.body
                        );
                      }}
                    >
                      Publish
                    </button>
                  )}
                  {!flags && entry.published !== null && (
                    <button
                      className="secondary"
                      onClick={() => {
                        ask(
                          "withdraw",
                          { id: entry.id, revision: entry.revision },
                          "Withdraw publication",
                          entry.name
                        );
                      }}
                    >
                      Withdraw
                    </button>
                  )}
                </div>
              </div>
            ))}
          </>
        )}
        {health && (
          <>
            <p>Checked {date(health.at)} · API, PostgreSQL and Redis responded.</p>
            <Metrics
              items={[
                ["Failed deletions", health.failed],
                ["Overdue requests", health.overdue],
                ["Denied admin actions · 24h", health.denied],
                ["Admin sessions", health.sessions],
              ]}
            />
          </>
        )}
        {data.audit && (
          <Table
            titles={["Time", "Action", "Outcome", "Admin ID", "Target ID", "Network hash"]}
            rows={data.audit.map((a) => [
              date(a.at),
              a.action,
              <span className={a.outcome}>{a.outcome}</span>,
              a.actorId ?? "—",
              a.targetId ?? "—",
              a.source ?? "—",
            ])}
          />
        )}
        {page === "storage" && (
          <div className="card">
            <span className="tag">Unavailable</span>
            <h3>Aggregate storage usage</h3>
            <p>
              Waiting for Phase 3 backup counts and encrypted storage totals. Backup contents remain private.
            </p>
          </div>
        )}
        {page === "billing" && (
          <div className="card">
            <span className="tag">Unavailable</span>
            <h3>Subscriptions and revenue</h3>
            <p>Waiting for Phase 5 billing and verified subscription events.</p>
          </div>
        )}
      </fieldset>
    </article>
  );
}

function Metrics({ items }: { items: [string, number][] }) {
  return (
    <div className="metrics">
      {items.map(([name, value], i) => (
        <div key={name} className="card">
          {items.length === 3 && (
            <span className="stat-icon">
              <Glyph icon={i === 0 ? "users" : i === 1 ? "seen" : "blocked"} />
            </span>
          )}
          <small>{name}</small>
          <strong>{value.toLocaleString()}</strong>
        </div>
      ))}
    </div>
  );
}

function Table({ titles, rows }: { titles: string[]; rows: ReactNode[][] }) {
  if (!rows.length) return <div className="card">No records yet.</div>;
  return (
    <div className="table">
      <table>
        <thead>
          <tr>
            {titles.map((t) => (
              <th key={t}>{t}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i}>
              {row.map((cell, j) => (
                <td key={titles[j]}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
