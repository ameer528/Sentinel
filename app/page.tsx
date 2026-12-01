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

export default function Home() {
  return (
    <div className="min-h-screen bg-navy-950 pb-20 md:pb-0 md:flex">
      {/* Sidebar (desktop) */}
      <aside className="hidden md:flex md:w-56 flex-col gap-1 border-r border-white/5 bg-navy-900 p-4">
        <div className="mb-6 text-lg font-semibold tracking-wide">
          <span className="text-accent-cyan">◆</span> SENTINEL
        </div>
        {modules.map((m) => (
          <div
            key={m.name}
            className={`rounded-lg px-3 py-2 text-sm ${
              m.active ? "bg-navy-700 text-white" : "text-white/60"
            }`}
          >
            {m.name}
          </div>
        ))}
      </aside>

      <main className="flex-1 p-4 md:p-8 space-y-4">
        <header className="flex items-center justify-between">
          <h1 className="text-xl font-semibold md:hidden">
            <span className="text-accent-cyan">◆</span> SENTINEL
          </h1>
          <span className="rounded-full border border-accent-teal/40 px-3 py-1 text-xs text-accent-teal">
            No workspace yet
          </span>
        </header>

        {/* Hero banner */}
        <section className="rounded-2xl border border-white/5 bg-gradient-to-br from-navy-700 to-navy-900 p-6">
          <h2 className="text-lg font-semibold">Your Business. Your Money. One Intelligent System.</h2>
          <p className="mt-2 text-sm text-white/60">
            Foundation build. Live features are added phase by phase. Nothing on this screen is fake data.
          </p>
        </section>

        {/* Stat cards: honest empty states */}
        <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {stats.map((s) => (
            <div key={s.label} className="rounded-xl border border-white/5 bg-navy-800 p-4">
              <div className="text-xs uppercase tracking-wide text-white/50">{s.label}</div>
              <div className="mt-2 text-2xl font-semibold text-white/30">—</div>
              <div className="mt-1 text-xs text-white/40">{s.note}</div>
            </div>
          ))}
        </section>

        {/* Table placeholder */}
        <section className="rounded-xl border border-white/5 bg-navy-800 p-4">
          <div className="text-sm font-medium">Recent activity</div>
          <p className="mt-3 text-sm text-white/50">Empty. Activity will appear here once records exist.</p>
        </section>
      </main>

      {/* Bottom nav (mobile) */}
      <nav className="fixed bottom-0 inset-x-0 flex justify-around border-t border-white/5 bg-navy-900 py-3 text-[11px] md:hidden">
        {modules.slice(0, 5).map((m) => (
          <span key={m.name} className={m.active ? "text-accent-cyan" : "text-white/50"}>
            {m.name.split(" ")[0]}
          </span>
        ))}
      </nav>
    </div>
  );
              }
