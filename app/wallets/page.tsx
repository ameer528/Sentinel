import Shell from "../components/Shell";
import { formatAmount } from "@/lib/money";
import { lamportsToSol, valueInCents } from "@/lib/decimal";
import { fetchTokenPrices, type TokenPrice } from "@/lib/coingecko";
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

export default async function WalletsPage({
  searchParams,
}: {
  searchParams: Promise<{ address?: string; network?: string }>;
}) {
  const sp = await searchParams;
  const address = (sp.address ?? "").trim().slice(0, 100);
  const network: Network = sp.network === "devnet" ? "devnet" : "mainnet-beta";

  let error: string | null = null;
  let priceNote: string | null = null;
  let wallet: Awaited<ReturnType<typeof loadWallet>> | null = null;
  let prices: Record<string, TokenPrice> = {};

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
    }
  }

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
            <p className="px-4 pb-2 text-[11px] text-white/40">
              Raw list from the blockchain. Transaction types and risk checks are added in the next step.
            </p>
            {wallet.signatures.length === 0 && <p className="p-6 text-sm text-white/40">No transactions found.</p>}
            {wallet.signatures.map((s) => (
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
