import Link from "next/link";
import { notFound } from "next/navigation";
import Shell from "../../components/Shell";
import { db } from "@/lib/db";
import { getContext } from "@/lib/context";
import { canCreate } from "@/lib/approvals";
import { lamportsToSol, valueInCents } from "@/lib/decimal";
import { formatAmount } from "@/lib/money";
import { fetchTokenPrices, type TokenPrice } from "@/lib/coingecko";
import { explorerAddress, explorerTx, loadWallet, shortAddress, type Network } from "@/lib/solana";
import { TYPE_LABELS, rawToDecimal, type TxType } from "@/lib/classify";
import { stablecoinSymbol, summarizeTransactions } from "@/lib/treasury";
import { ensureDefaultCategories } from "@/lib/treasury-db";
import { setAlertStatus, setCategory, syncWallet } from "../actions";

export const dynamic = "force-dynamic";

const WSOL = "So11111111111111111111111111111111111111112";
const MAX_TOKENS = 29;

const input =
  "rounded-xl border border-white/10 bg-ink-800 px-2 py-1 text-xs text-white outline-none focus:border-violet-main";

const dateText = (d: Date) => d.toISOString().slice(0, 16).replace("T", " ") + " UTC";

export default async function WalletDetail({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; synced?: string; alerts?: string; warn?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const { org, role } = await getContext();

  // Data isolation: only this organisation's wallets can be opened.
  const wallet = await db.wallet.findFirst({ where: { id, orgId: org.id } });
  if (!wallet) notFound();
  const network: Network = wallet.network === "devnet" ? "devnet" : "mainnet-beta";
  await ensureDefaultCategories(org.id);

  const [txs, categories, alerts] = await Promise.all([
    db.transaction.findMany({
      where: { walletId: wallet.id, orgId: org.id },
      include: { category: true },
      orderBy: { blockTime: "desc" },
      take: 50,
    }),
    db.transactionCategory.findMany({ where: { orgId: org.id }, orderBy: { name: "asc" } }),
    db.riskAlert.findMany({
      where: { walletId: wallet.id, orgId: org.id, status: "open" },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  let live: Awaited<ReturnType<typeof loadWallet>> | null = null;
  let liveError: string | null = null;
  let prices: Record<string, TokenPrice> = {};
  let priceNote: string | null = null;
  if (!wallet.isDemo) {
    try {
      live = await loadWallet(wallet.address, network);
    } catch (e) {
      liveError = e instanceof Error ? e.message : "Could not load this wallet.";
    }
    if (live && network === "mainnet-beta") {
      const r = await fetchTokenPrices([WSOL, ...live.tokens.slice(0, MAX_TOKENS).map((t) => t.mint)]);
      prices = r.prices;
      priceNote = r.error;
    } else if (live) {
      priceNote = "Prices are not shown on Devnet: Devnet tokens have no real market value.";
    }
  }

  const sampleNet = summarizeTransactions(
    txs.map((t) => ({
      direction: t.direction, type: t.type, tokenMint: t.tokenMint, amountRaw: t.amountRaw,
      decimals: t.decimals, blockTime: t.blockTime, category: t.category?.name ?? null,
    })),
    null,
  ).netLamports;

  const solText = live ? lamportsToSol(live.lamports) : wallet.isDemo ? lamportsToSol(sampleNet < 0n ? 0n : sampleNet) : "—";
  const solPrice = prices[WSOL];
  const solCents = live && solPrice ? valueInCents(solText, solPrice.usd) : null;

  const amountText = (t: (typeof txs)[number]) => {
    if (!/^\d+$/.test(t.amountRaw)) return "—";
    if (t.tokenMint === null) return `${lamportsToSol(BigInt(t.amountRaw))} SOL`;
    return `${rawToDecimal(BigInt(t.amountRaw), t.decimals)} ${t.symbol ?? shortAddress(t.tokenMint)}`;
  };

  return (
    <Shell active="Treasury" orgName={org.name} isDemo={org.isDemo}>
      <Link href="/treasury" className="text-sm text-violet-soft">← Treasury</Link>

      {sp.error && (
        <div className="rounded-xl border border-down/40 bg-down/10 px-4 py-2 text-sm text-down">{sp.error}</div>
      )}
      {sp.synced !== undefined && (
        <div className="rounded-xl border border-up/40 bg-up/10 px-4 py-2 text-sm text-up">
          Read {sp.synced} transaction(s) from the blockchain. {sp.alerts ?? 0} new alert(s) saved.
        </div>
      )}
      {sp.warn && (
        <div className="rounded-xl border border-white/10 bg-ink-800 px-4 py-2 text-xs text-white/60">{sp.warn}</div>
      )}

      <section className="space-y-2 rounded-2xl border border-white/5 bg-ink-900 p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="text-base font-semibold">{wallet.name}</div>
          <span className="rounded-full border border-white/15 px-2 py-0.5 text-[10px]">{wallet.label}</span>
        </div>
        <div className="break-all text-[11px] text-white/50">{wallet.address}</div>
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          {wallet.isDemo ? (
            <span className="rounded-full border border-violet-main/50 bg-violet-main/10 px-2 py-0.5 text-violet-soft">
              DEMO WALLET · sample records, not on the blockchain
            </span>
          ) : (
            <>
              <span className="rounded-full border border-violet-main/40 bg-violet-main/10 px-2 py-0.5 text-violet-soft">
                LIVE BLOCKCHAIN DATA · {network}
              </span>
              <a href={explorerAddress(wallet.address, network)} target="_blank" rel="noreferrer" className="text-white/50 underline">
                Solana Explorer
              </a>
            </>
          )}
        </div>
      </section>

      <section className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl border border-white/5 bg-ink-800 p-4">
          <div className="text-[11px] uppercase tracking-wide text-white/40">SOL balance</div>
          <div className="mt-2 break-all text-lg font-semibold">{solText} SOL</div>
          <div className="mt-1 text-xs text-white/40">
            {wallet.isDemo ? "Calculated from sample records" : solCents !== null ? `USD ${formatAmount(Number(solCents))}` : "No price data"}
          </div>
        </div>
        <div className="rounded-2xl border border-white/5 bg-ink-800 p-4">
          <div className="text-[11px] uppercase tracking-wide text-white/40">Open alerts</div>
          <div className="mt-2 text-lg font-semibold">{alerts.length}</div>
          <div className="mt-1 text-xs text-white/40">Needing review</div>
        </div>
      </section>

      {liveError && (
        <div className="rounded-xl border border-down/40 bg-down/10 px-4 py-2 text-sm text-down">{liveError}</div>
      )}
      {priceNote && (
        <div className="rounded-xl border border-white/10 bg-ink-800 px-4 py-2 text-xs text-white/60">{priceNote}</div>
      )}

      {!wallet.isDemo && canCreate(role) && (
        <form action={syncWallet} className="rounded-2xl border border-white/5 bg-ink-900 p-4">
          <input type="hidden" name="id" value={wallet.id} />
          <p className="mb-3 text-xs text-white/50">
            Reads the 10 most recent transactions from the blockchain, saves them to your records, and checks them for
            unusual activity.
          </p>
          <button type="submit" className="rounded-full bg-gradient-to-r from-violet-main to-violet-deep px-5 py-2 text-sm font-medium">
            Sync and analyse transactions
          </button>
        </form>
      )}

      {/* Alerts */}
      {alerts.map((a) => (
        <section key={a.id} className="space-y-2 rounded-2xl border border-white/5 bg-ink-900 p-4 text-xs">
          <div className="flex items-center justify-between gap-2">
            <div className="text-sm font-medium">{a.title}</div>
            <span className="rounded-full border border-violet-main/50 px-2 py-0.5 text-[10px] uppercase text-violet-soft">{a.severity}</span>
          </div>
          {a.isDemo && <div className="text-[10px] text-violet-soft">DEMO ALERT (sample)</div>}
          <div><span className="text-white/40">What happened: </span>{a.whatHappened}</div>
          <div>
            <div className="text-white/40">Evidence</div>
            <ul className="list-disc space-y-1 pl-4">{a.evidence.split("\n").map((e, i) => <li key={i}>{e}</li>)}</ul>
          </div>
          <div><span className="text-white/40">Why it deserves attention: </span>{a.whyItMatters}</div>
          <div>
            <div className="text-white/40">What to verify</div>
            <ul className="list-disc space-y-1 pl-4">{a.toVerify.split("\n").map((e, i) => <li key={i}>{e}</li>)}</ul>
          </div>
          {canCreate(role) && (
            <form action={setAlertStatus} className="flex gap-2 pt-1">
              <input type="hidden" name="id" value={a.id} />
              <button type="submit" name="status" value="reviewed" className="rounded-full border border-up/50 px-3 py-1 text-up">
                Mark reviewed
              </button>
              <button type="submit" name="status" value="dismissed" className="rounded-full border border-white/20 px-3 py-1 text-white/60">
                Dismiss
              </button>
            </form>
          )}
        </section>
      ))}

      {/* Live token holdings */}
      {live && (
        <section className="overflow-hidden rounded-2xl border border-white/5 bg-ink-900">
          <div className="p-4 text-sm font-medium">Token holdings</div>
          <p className="px-4 pb-2 text-[11px] text-white/40">
            Quantities come from the blockchain. USD values are estimates from CoinGecko prices and shown separately.
          </p>
          <div className="grid grid-cols-3 border-y border-white/5 px-4 py-2 text-[11px] text-white/40">
            <span>Token</span><span>Quantity</span><span>Est. value</span>
          </div>
          {live.tokens.length === 0 && <p className="p-6 text-sm text-white/40">No token balances found.</p>}
          {live.tokens.slice(0, MAX_TOKENS).map((t, i) => {
            const price = prices[t.mint];
            const cents = price ? valueInCents(t.uiAmount, price.usd) : null;
            const stable = stablecoinSymbol(t.mint);
            return (
              <div key={`${t.mint}-${i}`} className="grid grid-cols-3 items-center border-b border-white/5 px-4 py-3 text-xs">
                <span>
                  <a href={explorerAddress(t.mint, network)} target="_blank" rel="noreferrer" className="underline">
                    {shortAddress(t.mint)}
                  </a>
                  {stable && <span className="block text-[10px] text-violet-soft">{stable} (matched by token address)</span>}
                </span>
                <span className="break-all">{t.uiAmount}</span>
                <span>{cents !== null ? `USD ${formatAmount(Number(cents))}` : <span className="text-white/40">no price</span>}</span>
              </div>
            );
          })}
          <p className="p-3 text-[11px] text-white/40">Prices: Data by Coingecko API.</p>
        </section>
      )}

      {/* Stored transactions */}
      <section className="overflow-hidden rounded-2xl border border-white/5 bg-ink-900">
        <div className="p-4 text-sm font-medium">Saved transactions</div>
        {txs.length === 0 && (
          <p className="px-4 pb-4 text-sm text-white/40">
            {wallet.isDemo ? "No sample transactions." : "Nothing saved yet. Tap “Sync and analyse transactions”."}
          </p>
        )}
        {txs.map((t) => (
          <div key={t.id} className="space-y-1 border-t border-white/5 px-4 py-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="rounded-full border border-white/15 px-2 py-0.5 text-[10px]">
                {TYPE_LABELS[t.type as TxType] ?? t.type}
              </span>
              <span className="text-white/50">{dateText(t.blockTime)}</span>
            </div>
            <div>
              {t.direction === "incoming" ? "+ " : t.direction === "outgoing" ? "− " : ""}
              {amountText(t)}
              {t.isDemo && <span className="ml-2 text-[10px] text-violet-soft">DEMO sample</span>}
            </div>
            {!t.isDemo && (
              <a href={explorerTx(t.signature, network)} target="_blank" rel="noreferrer" className="text-violet-soft underline">
                {shortAddress(t.signature)} on Explorer
              </a>
            )}
            {canCreate(role) && (
              <form action={setCategory} className="flex items-center gap-2 pt-1">
                <input type="hidden" name="txId" value={t.id} />
                <select name="categoryId" defaultValue={t.categoryId ?? ""} className={input}>
                  <option value="">Uncategorised</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
                <button type="submit" className="rounded-full border border-white/20 px-3 py-1 text-white/70">Save</button>
              </form>
            )}
          </div>
        ))}
      </section>
    </Shell>
  );
      }
