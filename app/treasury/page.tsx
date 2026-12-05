import Link from "next/link";
import Shell from "../components/Shell";
import FlowChart from "../components/FlowChart";
import SpendingChart from "../components/SpendingChart";
import { db } from "@/lib/db";
import { getContext } from "@/lib/context";
import { canCreate } from "@/lib/approvals";
import { formatAmount } from "@/lib/money";
import { lamportsToSol, valueInCents } from "@/lib/decimal";
import { fetchTokenPrices } from "@/lib/coingecko";
import { getSolBalance } from "@/lib/solana-balance";
import { periodStart } from "@/lib/agent-tools";
import { DEFAULT_LABELS, MAX_WALLETS, summarizeTransactions } from "@/lib/treasury";
import { dailyFlows } from "@/lib/treasury-chart";
import { ensureDefaultCategories, loadTreasuryTransactions } from "@/lib/treasury-db";
import { addCategory, addWallet } from "./actions";

export const dynamic = "force-dynamic";

const WSOL = "So11111111111111111111111111111111111111112";
const FLOW_DAYS = 14;
const SPEND_DAYS = 30;

const input =
  "w-full rounded-xl border border-white/10 bg-ink-800 px-3 py-2 text-sm text-white placeholder-white/30 outline-none focus:border-violet-main";

type Balance = { id: string; lamports: bigint | null; sample: boolean; error: string | null };

export default async function TreasuryPage({ searchParams }: { searchParams: Promise<{ error?: string; saved?: string }> }) {
  const sp = await searchParams;
  const { org, role } = await getContext();
  await ensureDefaultCategories(org.id);

  const [wallets, txRows, categories, alerts, pending] = await Promise.all([
    db.wallet.findMany({ where: { orgId: org.id }, orderBy: { createdAt: "asc" } }),
    loadTreasuryTransactions(org.id),
    db.transactionCategory.findMany({ where: { orgId: org.id }, orderBy: { name: "asc" } }),
    db.riskAlert.findMany({
      where: { orgId: org.id, status: "open" },
      include: { wallet: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
      take: 5,
    }),
    db.approvalRequest.count({ where: { orgId: org.id, status: "pending_approval" } }),
  ]);

  const stored = txRows.map((t) => ({
    walletId: t.walletId,
    direction: t.direction,
    type: t.type,
    tokenMint: t.tokenMint,
    amountRaw: t.amountRaw,
    decimals: t.decimals,
    blockTime: t.blockTime,
    category: t.category?.name ?? null,
  }));
  const now = new Date();
  const weekStart = periodStart("week", now);

  const flows = dailyFlows(stored, FLOW_DAYS, now);
  const monthSpending = summarizeTransactions(
    stored,
    new Date(now.getTime() - SPEND_DAYS * 24 * 60 * 60 * 1000),
  ).spendingByCategory;

  const balances: Balance[] = await Promise.all(
    wallets.map(async (w): Promise<Balance> => {
      if (w.isDemo) {
        const net = summarizeTransactions(stored.filter((s) => s.walletId === w.id), null).netLamports;
        return { id: w.id, lamports: net < 0n ? 0n : net, sample: true, error: null };
      }
      const r = await getSolBalance(w.address, w.network === "devnet" ? "devnet" : "mainnet-beta");
      return "error" in r
        ? { id: w.id, lamports: null, sample: false, error: r.error }
        : { id: w.id, lamports: r.lamports, sample: false, error: null };
    }),
  );

  const needsPrice = wallets.some((w) => !w.isDemo && w.network === "mainnet-beta");
  const priceResult = needsPrice ? await fetchTokenPrices([WSOL]) : null;
  const solPrice = priceResult?.prices[WSOL];

  const rows = wallets.map((w) => {
    const b = balances.find((x) => x.id === w.id)!;
    const cents =
      solPrice && !w.isDemo && w.network === "mainnet-beta" && b.lamports !== null
        ? valueInCents(lamportsToSol(b.lamports), solPrice.usd)
        : null;
    const week = summarizeTransactions(stored.filter((s) => s.walletId === w.id), weekStart);
    return { w, b, cents, week };
  });

  const totalLamports = balances.reduce((sum, b) => sum + (b.lamports ?? 0n), 0n);
  const pricedCents = rows.reduce((sum, r) => sum + (r.cents ?? 0n), 0n);
  const anySample = balances.some((b) => b.sample);
  const chartNote = anySample
    ? `Built from ${stored.length} stored transaction records. Demo workspaces use sample records, not live blockchain data.`
    : `Built from ${stored.length} stored transaction records. Analyze a wallet to add more. Plain SOL transfers only.`;

  return (
    <Shell active="Treasury" orgName={org.name} isDemo={org.isDemo}>
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Treasury</h2>
        <Link
          href="/treasury/report"
          className="rounded-full border border-white/20 px-4 py-2 text-sm text-white/80"
        >
          Reports
        </Link>
      </div>

      {sp.error && (
        <div className="rounded-xl border border-down/40 bg-down/10 px-4 py-2 text-sm text-down">{sp.error}</div>
      )}
      {sp.saved && (
        <div className="rounded-xl border border-up/40 bg-up/10 px-4 py-2 text-sm text-up">Saved.</div>
      )}

      <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <div className="rounded-2xl border border-white/5 bg-ink-800 p-4">
          <div className="text-[11px] uppercase tracking-wide text-white/40">Total SOL</div>
          <div className="mt-2 break-all text-lg font-semibold">{wallets.length ? `${lamportsToSol(totalLamports)} SOL` : "—"}</div>
          <div className="mt-1 text-xs text-white/40">
            {anySample ? "Calculated from sample records" : wallets.length ? "Live from the blockchain" : "No wallets yet"}
          </div>
        </div>
        <div className="rounded-2xl border border-white/5 bg-ink-800 p-4">
          <div className="text-[11px] uppercase tracking-wide text-white/40">Est. value (SOL)</div>
          <div className="mt-2 text-lg font-semibold">{pricedCents > 0n ? `USD ${formatAmount(Number(pricedCents))}` : "—"}</div>
          <div className="mt-1 text-xs text-white/40">{pricedCents > 0n ? "Mainnet wallets, CoinGecko price" : "Needs a mainnet wallet and price"}</div>
        </div>
        <div className="rounded-2xl border border-white/5 bg-ink-800 p-4">
          <div className="text-[11px] uppercase tracking-wide text-white/40">Open risk alerts</div>
          <div className="mt-2 text-lg font-semibold">{alerts.length}</div>
          <div className="mt-1 text-xs text-white/40">Needing review</div>
        </div>
        <Link href="/approvals?status=pending_approval" className="rounded-2xl border border-white/5 bg-ink-800 p-4">
          <div className="text-[11px] uppercase tracking-wide text-white/40">Pending approvals</div>
          <div className="mt-2 text-lg font-semibold">{pending}</div>
          <div className="mt-1 text-xs text-white/40">Tap to review</div>
        </Link>
      </section>

      <FlowChart flows={flows} note={chartNote} />
      <SpendingChart items={monthSpending} days={SPEND_DAYS} />

      <section className="overflow-hidden rounded-2xl border border-white/5 bg-ink-900">
        <div className="p-4 text-sm font-medium">Wallets</div>
        {rows.length === 0 && <p className="px-4 pb-4 text-sm text-white/40">No wallets registered yet. Add one below.</p>}
        {rows.map(({ w, b, cents, week }) => (
          <Link key={w.id} href={`/treasury/${w.id}`} className="block space-y-1 border-t border-white/5 px-4 py-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm">{w.name}</span>
              <span className="rounded-full border border-white/15 px-2 py-0.5 text-[10px]">{w.label}</span>
            </div>
            <div className="text-white/50">
              {b.error ? (
                <span className="text-down">{b.error}</span>
              ) : (
                <>
                  {b.lamports !== null ? `${lamportsToSol(b.lamports)} SOL` : "—"}
                  {cents !== null ? ` · USD ${formatAmount(Number(cents))}` : ""}
                </>
              )}
              {" · "}
              {w.network}
              {w.isDemo ? " · DEMO sample" : ""}
            </div>
            <div className="text-[11px] text-white/40">
              Last 7 days: in {lamportsToSol(week.incomingLamports)} SOL · out {lamportsToSol(week.outgoingLamports)} SOL
            </div>
          </Link>
        ))}
        {priceResult?.error && <p className="border-t border-white/5 px-4 py-2 text-[11px] text-white/40">{priceResult.error}</p>}
      </section>

      {alerts.length > 0 && (
        <section className="overflow-hidden rounded-2xl border border-white/5 bg-ink-900">
          <div className="p-4 text-sm font-medium">Open risk alerts</div>
          {alerts.map((a) => (
            <Link
              key={a.id}
              href={a.walletId ? `/treasury/${a.walletId}` : "/treasury"}
              className="block space-y-1 border-t border-white/5 px-4 py-3 text-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <span>{a.title}</span>
                <span className="text-[10px] uppercase text-violet-soft">{a.severity}</span>
              </div>
              <div className="text-white/50">
                {a.wallet?.name ?? "Wallet"}: {a.whatHappened}
                {a.isDemo ? " · demo" : ""}
              </div>
            </Link>
          ))}
        </section>
      )}

      {canCreate(role) && (
        <form action={addWallet} className="space-y-3 rounded-2xl border border-white/5 bg-ink-900 p-4">
          <div className="text-sm font-medium">Register a wallet</div>
          <p className="text-[11px] text-white/40">
            Public address only ({wallets.length} of {MAX_WALLETS} used). SENTINEL never asks for seed phrases or private keys.
          </p>
          <input name="name" required minLength={2} maxLength={60} placeholder="Wallet name (e.g. Operations)" className={input} />
          <input name="address" required maxLength={60} placeholder="Solana address" className={input} />
          <select name="network" defaultValue="devnet" className={input}>
            <option value="devnet">Devnet (test network)</option>
            <option value="mainnet-beta">Mainnet (read-only)</option>
          </select>
          <select name="label" defaultValue="Operations" className={input}>
            {DEFAULT_LABELS.map((l) => (
              <option key={l} value={l}>{l}</option>
            ))}
          </select>
          <input name="customLabel" maxLength={30} placeholder="Or type a custom label (optional)" className={input} />
          <button type="submit" className="rounded-full bg-gradient-to-r from-violet-main to-violet-deep px-5 py-2 text-sm font-medium">
            Add wallet
          </button>
        </form>
      )}

      {canCreate(role) && (
        <form action={addCategory} className="space-y-3 rounded-2xl border border-white/5 bg-ink-900 p-4">
          <div className="text-sm font-medium">Spending categories</div>
          <div className="flex flex-wrap gap-2 text-[11px] text-white/60">
            {categories.map((c) => (
              <span key={c.id} className="rounded-full border border-white/10 px-2 py-0.5">{c.name}</span>
            ))}
          </div>
          <input name="name" required minLength={2} maxLength={30} placeholder="New category (e.g. Legal)" className={input} />
          <button type="submit" className="rounded-full border border-white/20 px-5 py-2 text-sm text-white/80">
            Add category
          </button>
        </form>
      )}
    </Shell>
  );
           }
