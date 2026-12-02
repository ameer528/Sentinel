import { loadDashboard } from "@/lib/dashboard";
import { formatAmount } from "@/lib/money";

export const dynamic = "force-dynamic";

const modules = [
  { name: "Dashboard", active: true },
  { name: "AI Assistant" },
  { name: "Invoices" },
  { name: "Payments" },
  { name: "Expenses" },
];

const statusStyle: Record<string, string> = {
  paid: "text-up",
  overdue: "text-down",
  partially_paid: "text-violet-soft",
  unpaid: "text-white/60",
};

export default async function Home() {
  const data = await loadDashboard();
  const cur = data?.org.currency ?? "USD";
  const money = (n: number) => `${cur} ${formatAmount(n)}`;

  const stats = !data
    ? []
    : data.isWeb3
      ? [
          { label: "SOL holdings", value: null, note: "No wallet added yet" },
          { label: "Risk alerts", value: null, note: "No wallet monitored yet" },
        ]
      : [
          { label: "Payments received", value: money(data.revenueMinor), note: "All recorded payments" },
          { label: "Outstanding", value: money(data.outstandingMinor), note: `${data.overdueCount} overdue` },
          { label: "Expenses", value: money(data.expensesMinor), note: "All recorded expenses" },
          { label: "Net recorded", value: money(data.revenueMinor - data.expensesMinor), note: "Payments minus expenses" },
        ];

  return (
    <div className="min-h-screen bg-ink-950 pb-20 md:pb-0 md:flex">
      <aside className="hidden md:flex md:w-56 flex-col gap-1 border-r border-white/5 bg-ink-900 p-4">
        <div className="mb-6 text-lg font-semibold tracking-wide">
          <span className="text-violet-soft">◆</span> SENTINEL
        </div>
        {modules.map((m) => (
          <div
            key={m.name}
            className={`rounded-full px-4 py-2 text-sm ${
              m.active ? "bg-gradient-to-r from-violet-main to-violet-deep text-white" : "text-white/50"
            }`}
          >
            {m.name}
          </div>
        ))}
      </aside>

      <main className="flex-1 p-4 md:p-8 space-y-4">
        <header className="flex items-center justify-between gap-2">
          <h1 className="text-xl font-semibold md:hidden">
            <span className="text-violet-soft">◆</span> SENTINEL
          </h1>
          <span className="rounded-full border border-white/10 bg-ink-800 px-3 py-1 text-xs text-white/60">
            {data ? data.org.name : "No workspace yet"}
          </span>
        </header>

        {data?.org.isDemo && (
          <div className="rounded-xl border border-violet-main/40 bg-violet-main/10 px-4 py-2 text-xs text-violet-soft">
            DEMO DATA: sample records stored in the app. Not real transactions.
          </div>
        )}

        <section className="relative overflow-hidden rounded-2xl border border-white/5 bg-ink-900 p-6">
          <div className="pointer-events-none absolute -left-10 -top-10 h-56 w-72 rounded-full bg-violet-main/40 blur-3xl" />
          <div className="relative">
            <h2 className="text-lg font-semibold">Your Business. Your Money. One Intelligent System.</h2>
            <p className="mt-2 text-sm text-white/60">
              {data
                ? "Figures below are calculated from the records in your database."
                : "Run the demo seed (npm run db:seed) to load the demo workspace."}
            </p>
          </div>
        </section>

        <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          {stats.map((s) => (
            <div key={s.label} className="rounded-2xl border border-white/5 bg-ink-800 p-4">
              <div className="text-[11px] uppercase tracking-wide text-white/40">{s.label}</div>
              <div className={`mt-2 text-lg font-semibold ${s.value ? "" : "text-white/25"}`}>
                {s.value ?? "—"}
              </div>
              <div className="mt-1 text-xs text-white/40">{s.note}</div>
            </div>
          ))}
        </section>

        {data && !data.isWeb3 && (
          <section className="overflow-hidden rounded-2xl border border-white/5 bg-ink-900">
            <div className="p-4 text-sm font-medium">Invoices</div>
            <div className="grid grid-cols-4 border-y border-white/5 px-4 py-2 text-[11px] text-white/40">
              <span>Customer</span><span>Total</span><span>Balance</span><span>Status</span>
            </div>
            {data.rows.length === 0 && <p className="p-6 text-sm text-white/40">No invoices yet.</p>}
            {data.rows.map((r) => (
              <div key={r.id} className="grid grid-cols-4 items-center border-b border-white/5 px-4 py-3 text-xs">
                <span>
                  {r.customerName}
                  <span className="block text-[10px] text-white/40">{r.number}</span>
                </span>
                <span>{formatAmount(r.totalMinor)}</span>
                <span>{formatAmount(r.balanceMinor)}</span>
                <span className={statusStyle[r.status]}>{r.status.replace("_", " ")}</span>
              </div>
            ))}
          </section>
        )}
      </main>

      <nav className="fixed bottom-0 inset-x-0 flex justify-around border-t border-white/5 bg-ink-900 py-3 text-[11px] md:hidden">
        {modules.map((m) => (
          <span key={m.name} className={m.active ? "text-violet-soft" : "text-white/40"}>
            {m.name.split(" ")[0]}
          </span>
        ))}
      </nav>
    </div>
  );
                }
