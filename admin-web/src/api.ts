export function request(path: string, body?: object, signal?: AbortSignal) {
  return fetch("/admin/v1/" + path, {
    method: body ? "POST" : "GET",
    mode: "same-origin",
    credentials: "same-origin",
    redirect: "error",
    cache: "no-store",
    headers: { "Content-Type": "application/json", "X-PayPlan-Admin": "1" },
    body: body ? JSON.stringify(body) : null,
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(15000)]) : AbortSignal.timeout(15000),
  });
}
