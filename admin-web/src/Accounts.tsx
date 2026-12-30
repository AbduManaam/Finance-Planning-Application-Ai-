import { useEffect, useEffectEvent, useState } from "react";
import { request } from "./api";
import "./accounts.css";

export type Account = {
  id: string;
  email: string;
  status: "active" | "blocked";
  verified: boolean;
  version: string | null;
  seen: string | null;
  created: string;
  sessions: number;
};
const columns = [
  ["email", "Email"],
  ["id", "User ID"],
  ["status", "Status"],
  ["verified", "Verification"],
  ["version", "App"],
  ["created", "Registered"],
  ["seen", "Last active"],
  ["sessions", "Sessions"],
] as const;
type Sort = (typeof columns)[number][0];
type Query = {
  search: string;
  status: string;
  verification: string;
  sort: Sort;
  desc: boolean;
  offset: number;
};
const initial: Query = { search: "", status: "", verification: "", sort: "created", desc: true, offset: 0 };
type Result = { total: number; rows: Account[] };
const limit = 50;
const displayDate = (stamp: string | null) =>
  stamp
    ? new Date(stamp).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })
    : "—";
type Props = { onSelect: (value: Account | null) => void; onExpired: () => void; revision: number };

export function Accounts({ onSelect, onExpired, revision }: Props) {
  const [query, setQuery] = useState(initial);
  const [draft, setDraft] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [result, setResult] = useState<{
    query: Query;
    revision: number;
    refresh: number;
    data?: Result;
    error?: string;
  }>();
  const expire = useEffectEvent(onExpired);
  const current =
    result?.query === query && result.refresh === refresh && result.revision === revision
      ? result
      : undefined;
  const data = current?.data;
  const typing = draft.trim() !== query.search;
  useEffect(() => {
    if (!typing) return;
    const timer = setTimeout(() => {
      setQuery((q) => ({ ...q, search: draft.trim(), offset: 0 }));
    }, 400);
    return () => {
      clearTimeout(timer);
    };
  }, [draft, typing]);
  useEffect(() => {
    const ctrl = new AbortController();
    const { verification, ...rest } = query;
    const payload = { ...rest, ...(verification ? { verified: verification === "verified" } : {}) };
    async function load() {
      try {
        const res = await request("directory", payload, ctrl.signal);
        ctrl.signal.throwIfAborted();
        if (res.status === 401 || res.status === 403) {
          expire();
          return;
        }
        if (!res.ok) throw new Error(String(res.status));
        const page = (await res.json()) as Result;
        ctrl.signal.throwIfAborted();
        if (query.offset > 0 && query.offset >= page.total) {
          setQuery({ ...query, offset: Math.max(0, Math.ceil(page.total / limit) - 1) * limit });
          return;
        }
        setResult({ query, revision, refresh, data: page });
      } catch (e) {
        if (!ctrl.signal.aborted)
          setResult({
            query,
            revision,
            refresh,
            error:
              e instanceof Error && e.message === "429"
                ? "Request limit reached. Wait a minute, then refresh."
                : "Could not load accounts. Refresh to retry.",
          });
      }
    }
    void load();
    return () => {
      ctrl.abort();
    };
  }, [query, refresh, revision]);
  function update(patch: Partial<Query>) {
    onSelect(null);
    setQuery({ ...query, search: draft.trim(), offset: 0, ...patch });
  }
  return (
    <div className="directory">
      <div className="filters">
        <label className="find">
          Search accounts
          <input
            type="search"
            placeholder="Email or user ID"
            autoComplete="off"
            value={draft}
            maxLength={320}
            onChange={(e) => {
              onSelect(null);
              setDraft(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && typing) update({});
            }}
          />
        </label>
        <label>
          Status
          <select
            value={query.status}
            onChange={(e) => {
              update({ status: e.target.value });
            }}
          >
            <option value="">All statuses</option>
            <option value="active">Active</option>
            <option value="blocked">Blocked</option>
          </select>
        </label>
        <label>
          Verification
          <select
            value={query.verification}
            onChange={(e) => {
              update({ verification: e.target.value });
            }}
          >
            <option value="">All users</option>
            <option value="verified">Verified</option>
            <option value="unverified">Unverified</option>
          </select>
        </label>
        <button
          className="secondary"
          onClick={() => {
            setDraft("");
            update(initial);
          }}
        >
          Reset
        </button>
      </div>
      <div className="bar">
        <strong aria-live="polite">
          {typing || !current
            ? "Loading accounts…"
            : data
            ? String(data.total) + (data.total === 1 ? " account" : " accounts")
            : "Accounts unavailable"}
        </strong>
        <button
          disabled={!current || typing}
          onClick={() => {
            onSelect(null);
            setRefresh((n) => n + 1);
          }}
        >
          Refresh
        </button>
      </div>
      {current?.error && <p role="alert">{current.error}</p>}
      {!typing && data && (
        <>
          <div className="table" role="region" aria-label="Account directory" tabIndex={0}>
            <table aria-label="Accounts">
              <thead>
                <tr>
                  {columns.map(([key, label]) => (
                    <th
                      key={key}
                      scope="col"
                      aria-sort={query.sort === key ? (query.desc ? "descending" : "ascending") : "none"}
                    >
                      <button
                        onClick={() => {
                          update({ sort: key, desc: query.sort === key ? !query.desc : false });
                        }}
                      >
                        {label}{" "}
                        <span aria-hidden="true">{key === query.sort ? (query.desc ? "↓" : "↑") : "↕"}</span>
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.rows.length === 0 && (
                  <tr>
                    <td colSpan={columns.length}>
                      No matching accounts. Try another search or reset the filters.
                    </td>
                  </tr>
                )}
                {data.rows.map((a) => (
                  <tr key={a.id}>
                    <td>
                      <button
                        className="email"
                        onClick={() => {
                          onSelect(a);
                        }}
                      >
                        {a.email}
                      </button>
                    </td>
                    <td>
                      <code title={a.id}>{a.id.slice(0, 8)}…</code>
                    </td>
                    <td>
                      <span className={"state " + a.status}>
                        {a.status === "active" ? "Active" : "Blocked"}
                      </span>
                    </td>
                    <td>{a.verified ? "Verified" : "Unverified"}</td>
                    <td>{a.version ?? "—"}</td>
                    <td title={new Date(a.created).toLocaleString()}>{displayDate(a.created)}</td>
                    <td title={a.seen ? new Date(a.seen).toLocaleString() : "No device activity"}>
                      {displayDate(a.seen)}
                    </td>
                    <td>{a.sessions}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {data.total > limit && (
            <div className="row pagination">
              <button
                disabled={!query.offset}
                onClick={() => {
                  update({ offset: query.offset - limit });
                }}
              >
                Previous
              </button>
              <span>
                {query.offset + 1}–{query.offset + data.rows.length} of {data.total}
              </span>
              <button
                disabled={query.offset + limit >= data.total}
                onClick={() => {
                  update({ offset: query.offset + limit });
                }}
              >
                Next
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
