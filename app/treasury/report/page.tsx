import Link from "next/link";
import Shell from "../../components/Shell";
import PrintButton from "../../components/PrintButton";
import { db } from "@/lib/db";
import { getContext } from "@/lib/context";
import { lamportsToSol } from "@/lib/decimal";
import { rawToDecimal } from "@/lib/classify";
import { PERIOD_LABEL, PERIODS, parsePeriod, periodStart } from "@/lib/agent-tools";
import { summarizeTransactions } from "@/lib/treasury";
import { loadTreasuryTransactions } from "@/lib/treasury-db";

export const dynamic = "force-dynamic";

const PERIOD_NAME: Record<(typeof PERIODS)[number], string> = {
  today: "Today",
  week: "7 days",
  month: "30 days",
  all: "All time",
};

export default async function TreasuryReport({ searchParams }: { searchParams: Promise<{ period?: string }> }) {
  const sp = await searchParams;
  const { org } = await getContext();
  const period = parsePeriod(sp.period, "week");
  const start = periodStart(period, new Date());

  const [txRows, alertCount] = await Promise.all([
    loadTreasuryTransactions(org.id),
    db.riskAlert.count({ where: { orgId: org.id, ...(start ? { createdAt: { gte: start } } : {}) } }),
  ]);

  const stored = txRows.map((t) => ({
    direction: t.direction,
    type: t.type,
    tokenMint: t.tokenMint,
    amountRaw: t.amountRaw,
    decimals: t.decimals,
    blockTime: t.blockTime,
    category: t.category?.name ?? null,
  }));
  const s = summarizeTransactions(stored, start);
  const inPeriod = txRows.filter((t) => !start || t.blockTime.getTime() >= start.getTime());
  const demoCount = inPeriod.filter((t) => t.isDemo).length;
  const liveCount = inPeriod.length - demoCount;

  return (
    <Shell active="Treasury" orgName={org.name} isDemo={org.isDemo}>
      <div className="flex items-center justify-between print:hidden">
        <Link href="/treasury" className="text-sm text-violet-soft">← Treasury</Link>
        <PrintButton />
      </div>

      <div className="flex flex-wrap gap-2 text-[11px] print:hidden">
        {PERIODS.map((p) => (
          <Link
            key={p}
            href={`/treasury/report?period=${p}`}
            className={`rounded-full border px-3 py-1 ${p === period ? "border-violet-main/60 text-violet-soft" : "border-white/10 text-white/50"}`}
          >
            {PERIOD_NAME[p]}
          </Link>
        ))}
        <a href={`/treasury/report/csv?period=${period}`} className="rounded-full border border-white/20 px-3 py-1 text-white/70">
          Download CSV
        </a>
      </div>

      <article className="space-y-4 rounded-2xl bg-white p-6 text-neutral-900 print:rounded-none print:p-0">
        <div>
          <div className="text-lg font-semibold">{org.name}</div>
          <div className="text-sm text-neutral-600">Treasury report: {PERIOD_LABEL[period]}</div>
          {org.isDemo && <div className="mt-1 text-xs font-medium text-purple-700">DEMO DATA: not a real report</div>}
        </div>

        <div className="grid grid-cols-2 gap-3 text-sm">
          <div className="rounded-lg border border-neutral-200 p-3">
            <div className="text-xs uppercase text-neutral-500">SOL received</div>
            <div className="font-semibold">{lamportsToSol(s.incomingLamports)} SOL</div>
          </div>
          <div className="rounded-lg border border-neutral-200 p-3">
            <div className="text-xs uppercase text-neutral-500">SOL sent</div>
            <div className="font-semibold">{lamportsToSol(s.outgoingLamports)} SOL</div>
          </div>
          <div className="rounded-lg border border-neutral-200 p-3">
            <div className="text-xs uppercase text-neutral-500">Net change</div>
            <div className="font-semibold">
              {s.netLamports < 0n ? "-" : ""}
              {lamportsToSol(s.netLamports < 0n ? -s.netLamports : s.netLamports)} SOL
            </div>
          </div>
          <div className="rounded-lg border border-neutral-200 p-3">
            <div className="text-xs uppercase text-neutral-500">Risk alerts raised</div>
            <div className="font-semibold">{alertCount}</div>
          </div>
        </div>

        <div>
          <div className="mb-1 text-sm font-semibold">Spending by category (SOL sent)</div>
          {s.spendingByCategory.length === 0 ? (
            <p className="text-sm text-neutral-500">No outgoing SOL in this period.</p>
          ) : (
            <table className="w-full text-sm">
              <tbody>
                {s.spendingByCategory.map((c) => (
                  <tr key={c.category} className="border-b border-neutral-200">
                    <td className="py-1">{c.category}</td>
                    <td className="py-1 text-right">{lamportsToSol(c.lamports)} SOL</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div>
          <div className="mb-1 text-sm font-semibold">Token movements</div>
          {s.tokens.length === 0 ? (
            <p className="text-sm text-neutral-500">No token transfers in this period.</p>
          ) : (
            <table className="w-full text-sm">
              <tbody>
                {s.tokens.map((t) => (
                  <tr key={t.mint} className="border-b border-neutral-200">
                    <td className="py-1">{t.symbol ?? `${t.mint.slice(0, 4)}…${t.mint.slice(-4)}`}</td>
                    <td className="py-1 text-right">
                      in {rawToDecimal(t.incomingRaw, t.decimals)} · out {rawToDecimal(t.outgoingRaw, t.decimals)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="mt-1 text-xs text-neutral-500">Token quantities only. No USD values are assumed in this report.</p>
        </div>

        <div className="border-t border-neutral-200 pt-2 text-xs text-neutral-500">
          {s.count} transaction(s) in period: {liveCount} from the live blockchain (synced), {demoCount} demo sample(s).
          Amounts include only transactions saved in SENTINEL. Generated {new Date().toISOString().slice(0, 16).replace("T", " ")} UTC.
        </div>
      </article>
    </Shell>
  );
        }
