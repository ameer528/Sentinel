# SENTINEL

**Your Business. Your Money. One Intelligent System.**

SENTINEL is an AI financial-operations assistant. It analyses Solana wallets, flags unusual activity with evidence you can check, and prepares payments that only a human can approve.

- **Live app:** https://sentinel-sigma-gilt-59.vercel.app
- **Demo video:** https://youtu.be/dBn36QDe7qQ
- **Code:** https://github.com/ameer528/Sentinel
- **Built for:** the Long Tail Solana Hackathon (CoinGecko API x Superteam). Tracks: AI Agents, Analytics.

> Token prices: **Data by Coingecko API**. Balances and transactions: Solana public RPC.

**Try it in one tap:** open the live app and choose **Open the Web3 treasury demo**. No account, wallet or key is needed.

---

## What it does

SENTINEL has one shared engine and two workspace types, chosen at signup.

**Web3 workspace (the main demo)**
- **Wallet intelligence.** Paste any public Solana address. No wallet connection, seed phrase or private key is needed. SENTINEL reads the live SOL balance, SPL token balances and recent transactions from Mainnet or Devnet.
- **Plain-language transaction classification.** Incoming transfer, outgoing transfer, token transfer, token account operation, swap (only for known swap programs), or other/unknown. When the data is not enough, SENTINEL says so and never invents a type.
- **Explainable risk alerts.** Every alert shows what happened, when, how long ago, which wallet, the exact evidence and threshold, why it deserves attention, and what to verify. Alerts are patterns worth a human look, never proof of fraud.
- **Treasury.** Register up to 10 wallets with labels, sync their transactions, categorise spending, see 14-day SOL in/out and 30-day spending-by-category charts, and export a report as CSV.
- **AI assistant.** Ask about unusual activity, treasury summaries and the largest outgoing transfers. Paste a transaction signature to have it explained.
- **Human approval.** Payment and Solana-transfer requests move through draft, pending approval, approved or rejected, then a simulated run. Spending limits are checked again at approval time, and every step is written to an audit trail.

**Business workspace (earlier, less tested)**
- Customers, invoices (with a printable view), payments, expenses, and an assistant that answers questions such as overdue invoices and who still owes money.

## Real, stored, simulated, demo

| Label | Meaning |
|---|---|
| **Live** | Wallet balances, tokens and transactions from Solana. Token prices from CoinGecko. |
| **Stored** | Treasury wallets, synced transactions, alerts, approvals and the audit trail in PostgreSQL. |
| **Simulated** | Execution of approved requests. Always labelled **SIMULATED**. No money moves and nothing is sent to any bank or blockchain. |
| **Demo** | Sample workspaces and fake wallets (named `DEMO-*-WALLET`). Always labelled demo data. |

## Safety principles

- The AI can only call a fixed list of read-only tools. The only thing it can create is a **payment draft**. A person must submit and approve it.
- Nothing in SENTINEL can move money. SENTINEL never asks for, stores or uses seed phrases or private keys.
- SENTINEL never claims an address is malicious or a transaction is fraudulent.
- Money is never handled as floating-point numbers. Currency is stored as integer minor units (cents). SOL and token amounts use BigInt.
- Every query is scoped to the user's organisation. Server actions validate all input on the server.
- Approvals: only owners and admins can approve. Self-approval is blocked when there are two or more approvers, and a sole approver's self-approval is recorded as such. A decision cannot be made twice.
- CSV export guards against spreadsheet formula injection.

## AI modes

- **Built-in mode (default, free).** Keyword rules choose one of the fixed tools. No AI key is needed and nothing leaves the app.
- **Advanced mode (optional).** Set `OPENAI_API_KEY` on the server. The assistant then uses OpenAI tool calling (maximum 4 steps) over the same fixed tools. Unknown tools and invalid arguments are rejected. If OpenAI fails, SENTINEL falls back to built-in mode and says so.
- SENTINEL never uses Anthropic or Claude APIs. Transaction explanations are built by SENTINEL's own rules and are not sent to OpenAI.

## Tech stack

Next.js 15 (App Router), React 19, TypeScript (strict), Tailwind CSS 3, Prisma 6 with PostgreSQL (Neon free tier), Node 22, deployed on Vercel. Tests use Node's built-in test runner.

## Architecture

```text
Browser (mobile-first)
   |
Next.js pages + server actions  --- middleware: signed-cookie session check
   |
   +-- lib/ pure logic (money, validation, classification, risk rules,
   |   approvals, treasury summaries, charts)        <- unit tested
   +-- lib/ data access (Prisma/PostgreSQL, scoped by organisation)
   +-- lib/ integrations: Solana JSON-RPC, CoinGecko, OpenAI (optional)
   |
Assistant: rules router OR OpenAI tool loop  ->  fixed read-only tools
                                              ->  payment DRAFT only
```

## Project structure

```text
app/            pages and server actions (assistant, treasury, wallets,
                approvals, invoices, customers, payments, expenses, welcome)
app/components/ shared UI (Shell, charts, print button)
lib/            pure logic, integrations and their *.test.ts files
prisma/         schema.prisma and the demo seed
middleware.ts   session gate (public: /welcome, /login, /signup)
SUBMISSION.md   hackathon submission text and demo script
```

## Getting started

Requirements: Node 22 and a PostgreSQL database (a free Neon database works).

```bash
npm install
cp .env.example .env      # then fill in the values below
npx prisma db push
npm run db:seed           # loads the demo workspaces
npm run dev
```

### Environment variables

| Name | Required | Notes |
|---|---|---|
| `DATABASE_URL` | Yes | PostgreSQL connection string. |
| `SESSION_SECRET` | Yes | 32 or more random characters. Sessions are rejected without it. |
| `COINGECKO_API_KEY` | For prices | Sent in the `x-cg-pro-api-key` header to `pro-api.coingecko.com`. Without it, prices show as unavailable. |
| `OPENAI_API_KEY` | No | Enables advanced AI mode. |
| `OPENAI_MODEL` | No | Defaults to `gpt-4o-mini`. |
| `SOLANA_MAINNET_RPC` | No | Defaults to the free public RPC, which rate-limits. |
| `SOLANA_DEVNET_RPC` | No | Defaults to the free public RPC. |

**Never commit real keys.** Keep them in your host's environment settings. Only `.env.example` belongs in the repo.

### Useful commands

```bash
npm test               # unit tests for the pure logic
npx tsc --noEmit       # type check
npm run build          # prisma generate, db push, seed, next build
```

The production build command is `prisma generate && prisma db push && tsx prisma/seed.ts && next build`. The seed deletes and recreates only records marked `isDemo` and the two demo users, so real data survives deploys.

## Demo script (about 3 minutes)

1. **Problem.** Teams cannot see what is happening in their wallets, and payments need control.
2. **Wallet lookup.** On Wallets, paste a public Solana address and run a Mainnet lookup. Show the live label, balance, tokens with prices and transactions.
3. **Risk alert.** Tap Analyze. Open an alert and read what happened, the evidence, why it matters and what to verify.
4. **Assistant.** Ask "Which wallets have unusual activity?", then ask it to create a payment request. It saves a draft only.
5. **Approval.** Open the draft, submit it, approve it, and run the simulation. Point at the SIMULATED banner and the audit trail.
6. **Report.** Open the treasury report and download the CSV.

More detail is in `SUBMISSION.md`.

## Known limitations

These are stated plainly so nobody has to discover them.

- **Execution is simulated.** There is no real wallet connection or signing yet.
- **Public RPC limits.** Wallet analysis uses the 10 most recent transactions, and the free public Solana servers can rate-limit.
- **Transaction explainer.** The live lookup only works for wallets registered in Treasury, because classification needs a wallet's point of view.
- **Charts** use stored transactions and plain SOL transfers only. A live wallet appears after it is analysed and synced.
- **Business workspace** (invoices, customers, payments, expenses) was built earlier and has had less testing than the Web3 flow.
- **Time zones.** Timestamps are shown in UTC.
- **Authentication.** Login rate limiting is in memory, so it is weak on serverless hosting. There is no password reset, email verification, session revocation or security-header policy yet.
- **Demo workspaces** are shared and writable by anyone who opens them. They are labelled and reset on each deploy.
- **Not built yet:** settings pages, products and services, customer editing, notifications, team invitations, conversation history, database migration files, ESLint and end-to-end tests.
- `npm audit` reports vulnerabilities in dependencies. Do not run `npm audit fix --force`.

## Roadmap

1. Devnet transfers signed by the user's own wallet, with an explicit confirmation step.
2. Charts and trends for the business workspace.
3. Password reset, email verification, session revocation, persistent rate limiting.
4. Team invitations, roles and an organisation switcher.
5. Migration files, ESLint, end-to-end tests, and one shared RPC module.
6. Subscription plans and a WhatsApp-ready communication layer.

## Hackathon

Built for the Long Tail Solana Hackathon, 1 to 15 December 2026. CoinGecko data is used for token prices through the onchain token price endpoint for Solana. Where CoinGecko has no price for a token, SENTINEL shows "no price" instead of guessing.
