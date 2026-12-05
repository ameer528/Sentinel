import { lamportsToSol } from "@/lib/decimal";
import { percentOf } from "@/lib/treasury-chart";

export default function SpendingChart({
  items,
  days,
}: {
  items: { category: string; lamports: bigint }[];
  days: number;
}) {
  const max = items.length > 0 ? items[0].lamports : 0n; // already sorted, largest first

  return (
    <section className="space-y-3 rounded-2xl border border-white/5 bg-ink-900 p-4">
      <div className="text-sm font-medium">Spending by category · last {days} days</div>

      {items.length === 0 || max === 0n ? (
        <p className="text-xs text-white/40">No outgoing SOL transfers recorded in this period.</p>
      ) : (
        <div className="space-y-3">
          {items.map((i) => (
            <div key={i.category} className="space-y-1">
              <div className="flex justify-between gap-3 text-xs">
                <span className="truncate">{i.category}</span>
                <span className="shrink-0 text-white/60">{lamportsToSol(i.lamports)} SOL</span>
              </div>
              <div className="h-2 rounded-full bg-ink-700">
                <div className="h-2 rounded-full bg-violet-main" style={{ width: `${percentOf(i.lamports, max)}%` }} />
              </div>
            </div>
          ))}
        </div>
      )}

      <p className="text-[11px] text-white/40">Quantities in SOL. Estimated USD values are shown separately above.</p>
    </section>
  );
}
