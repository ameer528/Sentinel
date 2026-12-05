# SENTINEL: Submission

**Tagline:** Your Business. Your Money. One Intelligent System.
**Tracks:** AI Agents (primary), Analytics
**Live app:** [PASTE VERCEL URL]
**Code:** [PASTE GITHUB URL]
**Demo video:** [PASTE VIDEO LINK]

## One-line pitch
SENTINEL is an AI financial-operations assistant that analyses Solana wallets, flags unusual activity with explainable evidence, and prepares payments that only a human can approve.

## Description
Small teams and Web3 treasuries lose time and money to scattered tools, unclear on-chain activity, and risky payment processes. SENTINEL gives them one workspace.

- **Wallet intelligence:** paste any public Solana address (no wallet connection, no keys). SENTINEL reads live balances, tokens and recent transactions from Solana, classifies each transaction, and prices tokens with CoinGecko where a price exists.
- **Explainable risk alerts:** every alert lists what happened, when, which wallet, the exact evidence and threshold, why it matters, and what to verify. SENTINEL never claims a wallet is malicious or a transaction is fraud.
- **AI assistant:** answers treasury and business questions using fixed, read-only tools over real records. It can only create payment drafts. It works without any paid AI key (rule-based mode) and can optionally use OpenAI.
- **Human approval:** payment requests move through draft, pending approval, approved or rejected, then a simulated run. Spending limits are re-checked at approval, and every step is written to an audit trail.
- **Reports:** a treasury report with CSV export.

## Why humans stay in control
The AI cannot move money. Nothing in the product sends funds. Approved requests run as a clearly labelled SIMULATION. No seed phrases or private keys are ever requested or stored.

## How we use Solana
Live read-only Solana RPC (Mainnet and Devnet): balances, SPL token accounts, signatures and parsed transactions. Transaction classification and risk rules run on this data.

## How we use CoinGecko
Token prices and 24h change from the onchain token price endpoint for Solana. Where CoinGecko has no price for a token, SENTINEL says "no price" instead of guessing. The app shows "Data by Coingecko API".

## Real, stored, simulated
- **Live:** wallet balances, tokens and transactions from Solana; prices from CoinGecko.
- **Stored:** treasury wallets, alerts, approvals, audit logs (PostgreSQL).
- **Simulated:** execution of approved requests. Always labelled SIMULATED.
- **Demo:** sample workspaces, always labelled demo data.

## Stack
Next.js 15, React 19, TypeScript, Tailwind CSS, Prisma, PostgreSQL (Neon), Vercel. Money is stored in integer minor units, and lamports use BigInt, so there is no floating-point money.

## Demo video script (about 3 minutes)
1. **0:00 Problem (15 s).** Teams cannot see what is happening in their wallets, and payments need control.
2. **0:15 Wallet lookup (40 s).** Open Wallets, paste a public Solana address, run Mainnet lookup. Show the live label, balance, tokens with prices and the transactions.
3. **0:55 Risk alert (30 s).** Open an alert. Read what happened, the evidence, why it matters and what to verify. Say that it never accuses anyone.
4. **1:25 Assistant (30 s).** Ask "Show unusual activity", then ask it to draft a payment. Say that it can only draft.
5. **1:55 Approval (40 s).** Open the draft, submit, approve, run the simulation. Point at the SIMULATED banner and the audit trail.
6. **2:35 Report (15 s).** Open the treasury report and download the CSV.
7. **2:50 Close (10 s).** Humans stay in control. Data by CoinGecko API.

## Known limitations
- Execution is simulated. There is no real wallet signing yet.
- Wallet analysis uses the 10 most recent transactions on public RPC servers, which can rate-limit.
- Timestamps are shown in UTC.
- Login rate limiting is in memory, and there is no password reset yet.
- Business-workspace features (invoices, customers) are earlier and less tested than the Web3 flow.

## Submission checklist (Superteam Earn, before 15 Dec 2026, 23:59 UTC)
- [ ] Live URL opens in a private browser window
- [ ] GitHub repo is public, no API keys in the code
- [ ] "Data by Coingecko API" visible on the Wallets page
- [ ] Demo video uploaded (2 to 4 minutes)
- [ ] Description and pitch pasted from this file
- [ ] Track chosen: AI Agents (and Analytics if the form allows)
- [ ] Any extra fields on the Earn page filled in
