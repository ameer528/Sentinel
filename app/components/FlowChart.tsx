import { lamportsToSol } from "@/lib/decimal";
import { largestFlow, percentOf, totalFlows, type DayFlow } from "@/lib/treasury-chart";

export default function FlowChart({ flows, note }: { flows: DayFlow[]; note: string }) {
  const max = largestFlow(flows);
  const totals = totalFlows(flows);

  return (
    <section className="space-y-3 rounded-2xl border border-white/5 bg-ink-900 p-4">
      <div className="text-sm font-medium">SOL in and out · last {flows.length} days (UTC)</div>

      {max === 0n ? (
        <p className="text-xs text-white/40">
          No SOL transfers recorded in this period. Add a wallet and analyze its transactions to see activity here.
        </p>
      ) : (
        <>
          <div className="flex h-32 items-end gap-1">
            {flows.map((f) => (
              <div
                key={f.day}
                className="flex h-full flex-1 items-end justify-center gap-px"
                title={`${f.day}: in ${lamportsToSol(f.incomingLamports)} SOL, out ${lamportsToSol(f.outgoingLamports)} SOL`}
              >
                <div className="w-1/2 rounded-t bg-up/70" style={{ height: `${percentOf(f.incomingLamports, max)}%` }} />
                <div className="w-1/2 rounded-t bg-down/70" style={{ height: `${percentOf(f.outgoingLamports, max)}%` }} />
              </div>
            ))}
          </div>
          <div className="flex justify-between text-[10px] text-white/40">
            <span>{flows[0].day.slice(5)}</span>
            <span>{flows[flows.length - 1].day.slice(5)}</span>
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px]">
            <span className="text-up">■ In {lamportsToSol(totals.incoming)} SOL</span>
            <span className="text-down">■ Out {lamportsToSol(totals.outgoing)} SOL</span>
            <span className="text-white/40">Tallest bar {lamportsToSol(max)} SOL</span>
          </div>
        </>
      )}

      <p className="text-[11px] text-white/40">{note}</p>
    </section>
  );
}
