const modules = [
  { name: "Dashboard", active: true },
  { name: "AI Assistant" },
  { name: "Invoices" },
  { name: "Payments" },
  { name: "Treasury" },
  { name: "Approvals" },
];

const stats = [
  { label: "Recorded revenue", note: "No invoices recorded yet" },
  { label: "Outstanding invoices", note: "No invoices recorded yet" },
  { label: "SOL holdings", note: "No wallet added yet" },
  { label: "Risk alerts", note: "No wallet monitored yet" },
];

const columns = ["Item", "Amount", "Status", "Date"];

export default function Home() {
  return (
    <div className="min-h-screen bg-ink-950 pb-20 md:pb-0 md:flex">
      {/* Sidebar (desktop) */}
      <aside className="hidden md:flex md:w-56 flex-col gap-1 border-r border-white/5 bg-ink-900 p-4">
        <div className="mb-6 text-lg font-semibold tracking-wide">
          <span className="text-violet-soft">◆</span> SENTINEL
        </div>
        {modules.map((m) => (
          <div
            key={m.name}
            className={`rounded-full px-4 py-2 text-sm ${
              m.active
                ? "bg-gradient-to-r from-violet-main to-violet-deep text-white"
                : "text-white/50"
            }`}
          >
            {m.name}
          </div>
        ))}
      </aside>

      <main className="flex-1 p-4 md:p-8 space-y-4">
        <header className="flex items-center justify-between">
          <h1 className="text-xl font-semibold md:hidden">
            <span className="text-violet-soft">◆</span> SENTINEL
          </h1>
          <span className="rounded-full border border-white/10 bg-ink-800 px-3 py-1 text-xs text-white/60">
            No workspace yet
          </span>
        </header>

        {/* Hero banner with violet glow */}
        <section className="relative overflow-hidden rounded-2xl border border-white/5 bg-ink-900 p-6">
          <div className="pointer-events-none absolute -left-10 -top-10 h-56 w-72 rounded-full bg-violet-main/40 blur-3xl" />
          <div className="relative">
            <h2 className="text-lg font-semibold">Your Business. Your Money. One Intelligent System.</h2>
            <p className="mt-2 text-sm text-white/60">
              Foundation build. Live features are added phase by phase. Nothing on this screen is fake data.
            </p>
          </div>
        </section>

        {/* Stat cards: honest empty states */}
        <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          {stats.map((s) => (
            <div key={s.label} className="rounded-2xl border border-white/5 bg-ink-800 p-4">
              <div className="text-[11px] uppercase tracking-wide text-white/40">{s.label}</div>
              <div className="mt-2 text-2xl font-semibold text-white/25">—</div>
              <div className="mt-1 text-xs text-white/40">{s.note}</div>
            </div>
          ))}
        </section>

        {/* Table with real headers, empty body */}
        <section className="overflow-hidden rounded-2xl border border-white/5 bg-ink-900">
          <div className="flex gap-2 p-4">
            <span className="rounded-full bg-gradient-to-r from-violet-main to-violet-deep px-4 py-1 text-xs">All</span>
            <span className="rounded-full bg-ink-700 px-4 py-1 text-xs text-white/50">Recent</span>
          </div>
          <div className="grid grid-cols-4 border-y border-white/5 px-4 py-2 text-[11px] text-white/40">
            {columns.map((c) => <span key={c}>{c}</span>)}
          </div>
          <p className="p-6 text-sm text-white/40">Empty. Activity will appear here once records exist.</p>
        </section>
      </main>

      {/* Bottom nav (mobile) */}
      <nav className="fixed bottom-0 inset-x-0 flex justify-around border-t border-white/5 bg-ink-900 py-3 text-[11px] md:hidden">
        {modules.slice(0, 5).map((m) => (
          <span key={m.name} className={m.active ? "text-violet-soft" : "text-white/40"}>
            {m.name.split(" ")[0]}
          </span>
        ))}
      </nav>
    </div>
  );
}
