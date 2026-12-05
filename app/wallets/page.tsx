import Shell from "../components/Shell";
import { formatAmount } from "@/lib/money";
import { lamportsToSol, valueInCents } from "@/lib/decimal";
import { fetchTokenPrices, type TokenPrice } from "@/lib/coingecko";
import { classifyTransaction, TYPE_LABELS, type ClassifiedTx } from "@/lib/classify";
import { detectRisks, RULE_SUMMARY, type RiskAlert } from "@/lib/risk";
import { fetchParsedTransactions } from "@/lib/solana-tx";
import { ageLabel, isOlderThanDays } from "@/lib/age";
import {
  explorerAddress,
  explorerTx,
  isValidSolanaAddress,
  loadWallet,
  shortAddress,
  type Network,
} from "@/lib/solana";

export const dynamic = "force-dynamic";

const WSOL = "So11111111111111111111111111111111111111112";
const MAX_TOKENS = 29;

const input =
  "w-full rounded-xl border border-white/10 bg-ink-800 px-3 py-2 text-sm text-white placeholder-white/30 outline-none focus:border-violet-main";

const usd = (cents: bigint) => `USD ${formatAmount(Number(cents))}`;
const when = (sec: number | null) =>
  sec === null ? "unknown time" : new Date(sec * 1000).toISOString().slice(0, 16).replace("T", " ") + " UTC";

const severityStyle: Record<RiskAlert["severity"], string> = {
  high: "border-down/50 bg-down/10 text-down",
  medium: "border-violet-main/50 bg-violet-main/10 text-violet-soft",
  low: "border-white/20 bg-white/5 text-white/70",
};

// The newest transaction time among the signatures an alert is based on.
function newestBlockTime(signatures: string[], txs: ClassifiedTx[]): number | null {
  let best: number | null = null;
  for (const sig of signatures) {
    const t = txs.find((x) => x.signature === sig)?.blockTime ?? null;
    if (t !== null && (best === null || t > best)) best = t;
  }
  return best;
}

export default async function WalletsPage({
  searchParams,
}: {
  searchParams: Promise<{ address?: string; network?: string; analyze?: string }>;
}) {
  const sp = await searchParams;
  const address = (sp.address ?? "").trim().slice(0, 100);
  const network: Network = sp.network === "devnet" ? "devnet" : "mainnet-beta";
  const analyze = sp.analyze === "1";

  let error: string | null = null;
  let priceNote: string | null = null;
  let wallet: Awaited<ReturnType<typeof loadWallet>> | null = null;
  let prices: Record<string, TokenPrice> = {};
  let analysis: { txs: ClassifiedTx[]; alerts: RiskAlert[]; note: string | null } | null = null;

  if (address) {
    if (!isValidSolanaAddress(address)) {
      error =
        "That is not a valid Solana address. Check for typos, and make sure it is a Solana address and not an Ethereum one.";
    } else {
      try {
        wallet = await loadWallet(address, network);
      } catch (e) {
        error = e instanceof Error ? e.message : "Could not load this wallet.";
      }
      if (wallet && network === "mainnet-beta") {
        const r = await fetchTokenPrices([WSOL, ...wallet.tokens.slice(0, MAX_TOKENS).map((t) => t.mint)]);
        prices = r.prices;
        priceNote = r.error;
      } else if (wallet) {
        priceNote = "Prices are not shown on Devnet: Devnet tokens have no real market value.";
      }
      if (wallet && analyze) {
        const fetched = await fetchParsedTransactions(network, wallet.signatures.map((s) => s.signature));
        const txs = wallet.signatures.map((s, i) => {
          const c = classifyTransaction(s.signature, fetched.results[i], address);
          return { ...c, blockTime: c.blockTime ?? s.blockTime };
        });
        analysis = { txs, alerts: detectRisks(txs, address), note: fetched.error };
      }
    }
  }

  const nowDate = new Date();
  const analysisTxs: ClassifiedTx[] = analysis ? analysis.txs : [];
  const alertTimes: (number | null)[] = analysis
    ? analysis.alerts.map((a) => newestBlockTime(a.signatures, analysisTxs))
    : [];

  const solText = wallet ? lamportsToSol(wallet.lamports) : "0";
  const solPrice = prices[WSOL];
  const solCents = wallet && solPrice ? valueInCents(solText, solPrice.usd) : null;

  const rows = (wallet ? wallet.tokens.slice(0, MAX_TOKENS) : [])
    .map((t) => {
      const price = prices[t.mint];
      return { ...t, price, cents: price ? valueInCents(t.uiAmount, price.usd) : null };
    })
    .sort((a, b) => {
      const x = b.cents ?? -1n;
      const y = a.cents ?? -1n;
      return x > y ? 1 : x < y ? -1 : 0;
    });

  const pricedCount = rows.filter((r) => r.cents !== null).length + (solCents !== null ? 1 : 0);
  const totalCents = rows.reduce((sum, r) => sum + (r.cents ?? 0n), solCents ?? 0n);
  const analyzeHref = `/wallets?address=${encodeURIComponent(address)}&network=${network}&analyze=1`;

  return (
    <Shell active="Wallets">
      <h2 className="text-lg font-semibold">Wallet intelligence</h2>
      <p className="text-xs text-white/40">
        Paste any public Solana address. No wallet connection, seed phrase or private key is ever needed.
      </p>

      <form method="get" className="space-y-3 rounded-2xl border border-white/5 bg-ink-900 p-4">
        <input name="address" defaultValue={address} required maxLength={100} placeholder="Solana wallet address" className={input} />
        <select name="network" defaultValue={network} className={input}>
          <option value="mainnet-beta">Mainnet (read-only)</option>
          <option value="devnet">Devnet (test network)</option>
        </select>
        <button
          type="submit"
          className="rounded-full bg-gradient-to-r from-violet-main to-violet-deep px-5 py-2 text-sm font-medium"
        >
          Look up wallet
        </button>
      </form>

      {error && (
        <div className="rounded-xl border border-down/40 bg-down/10 px-4 py-2 text-sm text-down">{error}</div>
      )}

      {wallet && (
        <>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded-full border border-violet-main/40 bg-violet-main/10 px-3 py-1 text-violet-soft">
              LIVE BLOCKCHAIN DATA · {network}
            </span>
            <a
              href={explorerAddress(address, network)}
              target="_blank"
              rel="noreferrer"
              className="text-white/50 underline"
            >
              {shortAddress(address)} on Solana Explorer
            </a>
          </div>

          <section className="grid grid-cols-2 gap-3">
            <div className="rounded-2xl border border-white/5 bg-ink-800 p-4">
              <div className="text-[11px] uppercase tracking-wide text-white/40">SOL balance</div>
              <div className="mt-2 break-all text-lg font-semibold">{solText} SOL</div>
              <div className="mt-1 text-xs text-white/40">{solCents !== null ? usd(solCents) : "No price data"}</div>
            </div>
            <div className="rounded-2xl border border-white/5 bg-ink-800 p-4">
              <div className="text-[11px] uppercase tracking-wide text-white/40">Priced holdings (est.)</div>
              <div className="mt-2 text-lg font-semibold">{pricedCount > 0 ? usd(totalCents) : "—"}</div>
              <div className="mt-1 text-xs text-white/40">Only holdings with a CoinGecko price</div>
            </div>
          </section>

          {priceNote && (
            <div className="rounded-xl border border-white/10 bg-ink-800 px-4 py-2 text-xs text-white/60">{priceNote}</div>
          )}

          {/* Risk alerts */}
          {analysis ? (
            <section className="space-y-3">
              <h3 className="text-sm font-semibold">Unusual activity</h3>
              {analysis.note && (
                <div className="rounded-xl border border-white/10 bg-ink-800 px-4 py-2 text-xs text-white/60">{analysis.note}</div>
              )}
              {analysis.alerts.length === 0 && (
                <div className="rounded-2xl border border-white/5 bg-ink-900 p-4 text-sm text-white/60">
                  No unusual activity found in the last {analysis.txs.length} transactions by the rules below. This does not
                  prove the wallet is safe, only that none of these patterns appeared.
                </div>
              )}
              {analysis.alerts.map((a, i) => {
                const newest = alertTimes[i] ?? null;
                const age = ageLabel(newest, nowDate);
                const older = isOlderThanDays(newest, 7, nowDate);
                return (
                  <div key={i} className="space-y-2 rounded-2xl border border-white/5 bg-ink-900 p-4 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-sm font-medium">{a.title}</div>
                      <span className={`rounded-full border px-2 py-0.5 text-[10px] uppercase ${severityStyle[a.severity]}`}>
                        {a.severity}
                      </span>
                    </div>
                    <div><span className="text-white/40">What happened: </span>{a.whatHappened}</div>
                    <div><span className="text-white/40">When: </span>{a.when}</div>
                    {age && (
                      <div>
                        <span className="text-white/40">How long ago: </span>
                        {age}
                        {older ? " · older activity" : ""}
                      </div>
                    )}
                    <div><span className="text-white/40">Wallet: </span>{shortAddress(a.wallet)}</div>
                    <div>
                      <div className="text-white/40">Evidence</div>
                      <ul className="list-disc space-y-1 pl-4">{a.evidence.map((e, k) => <li key={k}>{e}</li>)}</ul>
                    </div>
                    <div><span className="text-white/40">Why it deserves attention: </span>{a.whyItMatters}</div>
                    <div>
                      <div className="text-white/40">What to verify</div>
                      <ul className="list-disc space-y-1 pl-4">{a.toVerify.map((v, k) => <li key={k}>{v}</li>)}</ul>
                    </div>
                    <div className="flex flex-wrap gap-2 pt-1">
                      {a.signatures.slice(0, 3).map((s) => (
                        <a key={s} href={explorerTx(s, network)} target="_blank" rel="noreferrer" className="text-violet-soft underline">
                          {shortAddress(s)}
                        </a>
                      ))}
                    </div>
                  </div>
                );
              })}
              <details className="text-[11px] text-white/40">
                <summary>The rules SENTINEL checks</summary>
                <ul className="mt-2 list-disc space-y-1 pl-4">{RULE_SUMMARY.map((r) => <li key={r}>{r}</li>)}</ul>
              </details>
            </section>
          ) : (
            <a
              href={analyzeHref}
              className="block rounded-full bg-gradient-to-r from-violet-main to-violet-deep px-5 py-3 text-center text-sm font-medium"
            >
              Analyze transactions for unusual activity
            </a>
          )}

          <section className="overflow-hidden rounded-2xl border border-white/5 bg-ink-900">
            <div className="p-4 text-sm font-medium">Token holdings</div>
            <div className="grid grid-cols-3 border-y border-white/5 px-4 py-2 text-[11px] text-white/40">
              <span>Token</span><span>Amount</span><span>Est. value</span>
            </div>
            {rows.length === 0 && <p className="p-6 text-sm text-white/40">No token balances found.</p>}
            {rows.map((r, i) => (
              <div key={`${r.mint}-${i}`} className="grid grid-cols-3 items-center border-b border-white/5 px-4 py-3 text-xs">
                <a href={explorerAddress(r.mint, network)} target="_blank" rel="noreferrer" className="underline">
                  {shortAddress(r.mint)}
                </a>
                <span className="break-all">{r.uiAmount}</span>
                <span>
                  {r.cents !== null ? usd(r.cents) : <span className="text-white/40">no price</span>}
                  {r.price?.change24h && (
                    <span className={`block text-[10px] ${r.price.change24h.startsWith("-") ? "text-down" : "text-up"}`}>
                      {Number(r.price.change24h).toFixed(1)}% 24h
                    </span>
                  )}
                </span>
              </div>
            ))}
            {wallet.tokens.length > MAX_TOKENS && (
              <p className="p-4 text-xs text-white/40">Showing the first {MAX_TOKENS} of {wallet.tokens.length} token accounts.</p>
            )}
          </section>

          <section className="overflow-hidden rounded-2xl border border-white/5 bg-ink-900">
            <div className="p-4 text-sm font-medium">Recent transactions</div>
            {!analysis && (
              <p className="px-4 pb-2 text-[11px] text-white/40">
                Raw list from the blockchain. Tap "Analyze transactions" above to classify and explain them.
              </p>
            )}
            {wallet.signatures.length === 0 && <p className="p-6 text-sm text-white/40">No transactions found.</p>}
            {analysis
              ? analysis.txs.map((t) => (
                  <div key={t.signature} className="space-y-1 border-t border-white/5 px-4 py-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded-full border border-white/15 px-2 py-0.5 text-[10px]">{TYPE_LABELS[t.type]}</span>
                      <span className="text-white/50">{when(t.blockTime)}</span>
                    </div>
                    <div>{t.explanation}</div>
                    {t.evidence.length > 0 && (
                      <ul className="list-disc space-y-0.5 pl-4 text-[11px] text-white/40">
                        {t.evidence.map((e, k) => <li key={k}>{e}</li>)}
                      </ul>
                    )}
                    <a href={explorerTx(t.signature, network)} target="_blank" rel="noreferrer" className="text-violet-soft underline">
                      {shortAddress(t.signature)} on Explorer
                    </a>
                  </div>
                ))
              : wallet.signatures.map((s) => (
                  <div key={s.signature} className="flex items-center justify-between border-t border-white/5 px-4 py-3 text-xs">
                    <a href={explorerTx(s.signature, network)} target="_blank" rel="noreferrer" className="underline">
                      {shortAddress(s.signature)}
                    </a>
                    <span className="text-white/50">{when(s.blockTime)}</span>
                    <span className={s.failed ? "text-down" : "text-up"}>{s.failed ? "failed" : "success"}</span>
                  </div>
                ))}
          </section>

          <p className="text-[11px] text-white/40">Prices: Data by Coingecko API. Amounts and transactions: Solana public RPC.</p>
        </>
      )}
    </Shell>
  );
  }
