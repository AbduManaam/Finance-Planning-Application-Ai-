/** Admin shell. Admins see totals only, never a single user's money data (FR-72). */
export function App() {
  return (
    <main className="shell">
      <h1>PayPlan Admin</h1>
      <p>Totals and configuration only. No user money data is ever shown here.</p>
    </main>
  );
}
