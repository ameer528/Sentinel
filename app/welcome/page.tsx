import Link from "next/link";
import { demoLogin } from "../auth/actions";
import { demoLoginWeb3 } from "../auth/demo-actions";

export const metadata = {
  title: "SENTINEL · Your Business. Your Money. One Intelligent System.",
  description:
    "An AI financial-operations assistant for Solana treasuries and small businesses. Humans stay in control.",
};

const FEATURES = [
  {
    title: "Wallet intelligence",
    body: "Paste any public Solana address. See live balances, tokens and recent transactions, explained in plain language. No wallet connection and no keys.",
  },
  {
    title: "Explainable alerts",
    body: "Every alert shows what happened, the exact evidence and threshold, why it matters and what to verify. SENTINEL never calls anything fraud.",
  },
  {
    title: "Human approval",
    body: "The assistant can only prepare drafts. People approve, and approved requests run as a clearly labelled simulation. Nothing in SENTINEL moves money.",
  },
];

const STEPS = [
  "Add a public Solana wallet, or paste an address to look it up.",
  "SENTINEL reads live data from Solana and prices tokens with CoinGecko.",
  "Ask the assistant questions, or paste a transaction signature to have it explained.",
  "Draft a payment, get it approved by a person, and keep a full audit trail.",
];

const TRUTH = [
  ["Live", "Wallet balances, tokens and transactions from Solana. Token prices from CoinGecko."],
  ["Stored", "Treasury wallets, alerts, approvals and the audit trail in the database."],
  ["Simulated", "Execution of approved requests. Always labelled SIMULATED."],
  ["Demo", "Sample workspaces, always labelled demo data."],
];

const primary =
  "w-full rounded-full bg-gradient-to-r from-violet-main to-violet-deep px-6 py-3 text-center text-sm font-medium";
const secondary = "w-full rounded-full border border-white/20 px-6 py-3 text-center text-sm text-white/80";

export default function Welcome() {
  return (
    <main className="min-h-screen bg-ink-950 text-white">
      <div className="mx-auto max-w-3xl space-y-8 px-4 py-6">
        <header className="flex items-center justify-between">
          <div className="text-base font-semibold">◆ SENTINEL</div>
          <Link href="/login" className="rounded-full border border-white/15 px-4 py-1.5 text-xs text-white/70">
            Log in
          </Link>
        </header>

        <section className="relative overflow-hidden rounded-2xl border border-white/5 bg-ink-900 p-6">
          <div className="pointer-events-none absolute -left-10 -top-10 h-56 w-72 rounded-full bg-violet-main/40 blur-3xl" />
          <div className="relative space-y-4">
            <h1 className="text-2xl font-semibold leading-tight">Your Business. Your Money. One Intelligent System.</h1>
            <p className="text-sm text-white/60">
              SENTINEL is an AI financial-operations assistant. It analyses Solana wallets, flags unusual activity with
              evidence you can check, and prepares payments that only a human can approve.
            </p>

            <div className="space-y-3 pt-1">
              <form action={demoLoginWeb3}>
                <button type="submit" className={primary}>
                  Open the Web3 treasury demo
                </button>
              </form>
              <form action={demoLogin}>
                <button type="submit" className={secondary}>
                  Open the business demo (retail store)
                </button>
              </form>
              <Link href="/signup" className={`block ${secondary}`}>
                Create your own workspace
              </Link>
            </div>
            <p className="text-[11px] text-white/40">
              The demos are shared workspaces with sample data, reset on every update. Never enter real information. No
              wallet or key needed.
            </p>
          </div>
        </section>

        <section className="grid gap-3 sm:grid-cols-3">
          {FEATURES.map((f) => (
            <div key={f.title} className="space-y-2 rounded-2xl border border-white/5 bg-ink-900 p-4">
              <div className="text-sm font-medium">{f.title}</div>
              <p className="text-xs leading-relaxed text-white/60">{f.body}</p>
            </div>
          ))}
        </section>

        <section className="space-y-3 rounded-2xl border border-white/5 bg-ink-900 p-4">
          <div className="text-sm font-medium">How it works</div>
          <ol className="space-y-2 text-xs text-white/60">
            {STEPS.map((s, i) => (
              <li key={s} className="flex gap-3">
                <span className="text-violet-soft">{i + 1}</span>
                <span>{s}</span>
              </li>
            ))}
          </ol>
        </section>

        <section className="space-y-3 rounded-2xl border border-white/5 bg-ink-900 p-4">
          <div className="text-sm font-medium">What is real, and what is not</div>
          <div className="space-y-2 text-xs">
            {TRUTH.map(([label, text]) => (
              <div key={label} className="flex gap-3">
                <span className="w-16 shrink-0 text-violet-soft">{label}</span>
                <span className="text-white/60">{text}</span>
              </div>
            ))}
          </div>
          <p className="text-[11px] text-white/40">
            SENTINEL never asks for seed phrases or private keys, and it cannot sign or send transactions.
          </p>
        </section>

        <footer className="space-y-1 pb-6 text-[11px] text-white/40">
          <p>Token prices: Data by Coingecko API. Balances and transactions: Solana public RPC.</p>
          <p>Built for the Long Tail Solana Hackathon.</p>
        </footer>
      </div>
    </main>
  );
}
