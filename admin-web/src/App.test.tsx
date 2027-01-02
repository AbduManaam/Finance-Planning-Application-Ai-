import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function response(role: string) {
  return Response.json({ role, expiresAt: new Date(Date.now() + 1800000).toISOString() });
}

function submit() {
  fireEvent.change(screen.getByLabelText("Work email"), { target: { value: "staff@example.test" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "example input" } });
  fireEvent.change(screen.getByLabelText("Authenticator code"), { target: { value: "001234" } });
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
}

describe("Admin access", () => {
  it("requires all three credentials and clears them on rejection", async () => {
    const api = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(new Response(null, { status: 401 }));
    vi.stubGlobal("fetch", api);
    render(<App />);
    expect(screen.getByRole("heading", { name: "PayPlan Admin" })).toBeInTheDocument();
    expect(screen.getByText(/No user money data is ever shown here/)).toBeInTheDocument();
    await screen.findByRole("button", { name: "Sign in" });
    submit();
    expect(await screen.findByRole("alert")).toHaveTextContent("Sign-in failed");
    expect(api).toHaveBeenLastCalledWith(
      "/admin/v1/login",
      expect.objectContaining({
        method: "POST",
        credentials: "same-origin",
        mode: "same-origin",
        body: JSON.stringify({ email: "staff@example.test", password: "example input", code: "001234" }),
      })
    );
    expect(screen.getByLabelText("Password")).toHaveValue("");
    expect(screen.getByLabelText("Authenticator code")).toHaveValue("");
  });

  it.each(["content", "support"])("restricts %s sessions and signs out", async (role) => {
    const api = vi
      .fn()
      .mockResolvedValueOnce(response(role))
      .mockImplementation((path: string) =>
        Promise.resolve(
          path.endsWith("/logout")
            ? new Response(null, { status: 204 })
            : Response.json(path.endsWith("/directory") ? { total: 0, rows: [] } : [])
        )
      );
    vi.stubGlobal("fetch", api);
    render(<App />);
    await screen.findByText(role === "content" ? "Save draft" : "0 accounts");
    const button = await screen.findByRole("button", { name: "Sign out" });
    expect(screen.queryByText("View audit log")).toBeNull();
    fireEvent.click(button);
    await screen.findByRole("button", { name: "Sign in" });
    expect(api).toHaveBeenLastCalledWith("/admin/v1/logout", expect.objectContaining({ method: "POST" }));
  });

  it("shows audit records only after login and clears them after revocation", async () => {
    const api = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(response("super_admin"))
      .mockResolvedValueOnce(
        Response.json({ accounts: 1, blocked: 0, seen: 0, tickets: 0, pending: 0, days: [] })
      )
      .mockResolvedValueOnce(
        Response.json([{ at: new Date().toISOString(), actorId: null, action: "login", outcome: "denied" }])
      )
      .mockResolvedValueOnce(new Response(null, { status: 403 }));
    vi.stubGlobal("fetch", api);
    render(<App />);
    await screen.findByRole("button", { name: "Sign in" });
    submit();
    await screen.findByText("Work queue");
    fireEvent.click(await screen.findByText("View audit log"));
    expect(await screen.findByText("denied")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Refresh audit log"));
    await waitFor(() => {
      expect(screen.queryByText("denied")).toBeNull();
    });
    expect(screen.getByRole("alert")).toHaveTextContent("session ended");
  });
});

it("requires confirmation and uses the returned account ID, never the email, when blocking", async () => {
  const account = {
    id: "9a3800f7-4d7a-4fd4-a10d-b8d53f00ef09",
    status: "active",
    sessions: 2,
    verified: true,
    seen: null,
    version: "1",
    created: "2026-02-01",
  };
  const api = vi
    .fn()
    .mockResolvedValueOnce(response("super_admin"))
    .mockResolvedValueOnce(
      Response.json({ accounts: 1, blocked: 0, seen: 0, tickets: 0, pending: 0, days: [] })
    )
    .mockResolvedValueOnce(Response.json({ total: 1, rows: [{ ...account, email: "example@example.test" }] }))
    .mockResolvedValueOnce(Response.json({ ...account, status: "blocked", sessions: 0 }))
    .mockResolvedValueOnce(
      Response.json({
        total: 1,
        rows: [{ ...account, email: "example@example.test", status: "blocked", sessions: 0 }],
      })
    );
  vi.stubGlobal("fetch", api);
  render(<App />);
  await screen.findByText("Work queue");
  fireEvent.click(screen.getByText("Accounts", { selector: "button" }));
  fireEvent.click(await screen.findByRole("button", { name: "example@example.test" }));
  fireEvent.click(await screen.findByText("Block account"));
  fireEvent.click(screen.getByText("Cancel"));
  expect(api).toHaveBeenCalledTimes(3);
  fireEvent.click(screen.getByText("Block account"));
  fireEvent.click(screen.getByText("Confirm"));
  await screen.findByText("Unblock account");
  expect(api).toHaveBeenCalledWith(
    "/admin/v1/block",
    expect.objectContaining({ body: JSON.stringify({ id: account.id, confirm: "block" }) })
  );
});

it("lets support reach older cases without exposing restricted views", async () => {
  const tickets = Array.from({ length: 51 }, (_, i) => ({
    id: "case" + String(i),
    userId: null,
    category: "access",
    state: "open",
    at: "2026-02-01",
  }));
  const api = vi
    .fn()
    .mockResolvedValueOnce(response("support"))
    .mockResolvedValueOnce(Response.json({ total: 0, rows: [] }))
    .mockResolvedValueOnce(Response.json(tickets))
    .mockResolvedValueOnce(Response.json(tickets.slice(50)));
  vi.stubGlobal("fetch", api);
  render(<App />);
  await screen.findByText("0 accounts");
  fireEvent.click(await screen.findByRole("button", { name: "Support" }));
  fireEvent.click(await screen.findByText("Next"));
  await screen.findByText("case50");
  expect(screen.queryByText("Feature flags")).toBeNull();
  expect(api).toHaveBeenLastCalledWith("/admin/v1/tickets?offset=50", expect.anything());
});

it("shows the directory on entry and combines search, status, verification and sorting", async () => {
  const calls: Record<string, unknown>[] = [];
  const api = vi
    .fn()
    .mockResolvedValueOnce(response("support"))
    .mockImplementation((_path: string, opts: RequestInit) => {
      calls.push(JSON.parse(opts.body as string) as Record<string, unknown>);
      const rows = Array.from({ length: 36 }, (_, i) => ({
        id: String(i),
        email: "demo" + String(i + 1) + "@example.test",
        created: "2026-01-01",
        status: "active",
        verified: true,
        seen: null,
        version: null,
        sessions: 0,
      }));
      return Promise.resolve(
        Response.json(calls.length === 1 ? { total: 36, rows } : { total: 0, rows: [] })
      );
    });
  vi.stubGlobal("fetch", api);
  render(<App />);
  await screen.findByText("36 accounts");
  expect(screen.getAllByRole("row")).toHaveLength(37);
  fireEvent.click(screen.getByText("demo36@example.test"));
  expect(screen.queryByText("Block account")).toBeNull();
  const input = screen.getByLabelText("Search accounts");
  fireEvent.change(input, { target: { value: "user" } });
  fireEvent.keyDown(input, { key: "Enter" });
  await screen.findByText(/No matching accounts/);
  fireEvent.change(screen.getByLabelText("Status"), { target: { value: "blocked" } });
  await screen.findByText(/No matching accounts/);
  fireEvent.change(screen.getByLabelText("Verification"), { target: { value: "unverified" } });
  await screen.findByText(/No matching accounts/);
  fireEvent.click(screen.getByRole("button", { name: "Email" }));
  await screen.findByText(/No matching accounts/);
  expect(calls.at(-1)).toEqual({
    search: "user",
    verified: false,
    status: "blocked",
    sort: "email",
    desc: false,
    offset: 0,
  });
  fireEvent.click(screen.getByText("Reset"));
  await screen.findByText(/No matching accounts/);
  expect(calls.at(-1)).toEqual({ search: "", status: "", sort: "created", desc: true, offset: 0 });
});
