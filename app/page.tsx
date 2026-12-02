import Shell from "./components/Shell";
import { loadDashboard } from "@/lib/dashboard";
import { formatAmount } from "@/lib/money";

export const dynamic = "force-dynamic";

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
    <Shell active="Dashboard" orgName={data?.org.name} isDemo={data?.org.isDemo}>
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
            <div className={`mt-2 text-lg font-semibold ${s.value ? "" : "text-white/25"}`}>{s.value ?? "—"}</div>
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
    </Shell>
  );
}
