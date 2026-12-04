import test from "node:test";
import assert from "node:assert/strict";
import { runTool, toolsFor, TREASURY_TOOLS, type AgentContext } from "./agent-tools.ts";
import { routeQuestion, parseDraftRequest, answerWithRules, WEB3_HELP_TEXT } from "./agent-rules.ts";
import { runAgentLoop, type ChatMessage } from "./openai-agent.ts";

const now = new Date("2026-12-03T12:00:00Z");
const ago = (d: number) => new Date(now.getTime() - d * 86_400_000);
const SOL = 1_000_000_000n;
const lam = (n: number) => (BigInt(n) * SOL).toString();

const ctx: AgentContext = {
  currency: "USD", now, invoices: [], payments: [], expenses: [], isWeb3: true,
  treasury: {
    wallets: [{ id: "w1", name: "Reserves (demo)", label: "Reserves", network: "devnet", isDemo: true }],
    txs: [
      { walletName: "Reserves (demo)", direction: "incoming", type: "incoming_transfer", tokenMint: null, symbol: "SOL", amountRaw: lam(500), decimals: 9, blockTime: ago(20), category: null, isDemo: true },
      { walletName: "Reserves (demo)", direction: "outgoing", type: "outgoing_transfer", tokenMint: null, symbol: "SOL", amountRaw: lam(100), decimals: 9, blockTime: ago(12), category: "Operations", isDemo: true },
      { walletName: "Reserves (demo)", direction: "outgoing", type: "outgoing_transfer", tokenMint: null, symbol: "SOL", amountRaw: lam(350), decimals: 9, blockTime: ago(2), category: null, isDemo: true },
      { walletName: "Operations (demo)", direction: "outgoing", type: "outgoing_transfer", tokenMint: null, symbol: "SOL", amountRaw: lam(12), decimals: 9, blockTime: ago(3), category: "Development", isDemo: true },
      { walletName: "Operations (demo)", direction: "incoming", type: "token_transfer", tokenMint: "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU", symbol: "USDC (Devnet)", amountRaw: "25000000000", decimals: 6, blockTime: ago(5), category: null, isDemo: true },
    ],
    alerts: [{
      walletName: "Reserves (demo)", severity: "medium", title: "Large share of SOL balance sent in one transaction",
      whatHappened: "350 SOL was sent from Reserves (demo).", evidence: "Balance before: 400 SOL.\nAmount sent: 350 SOL, which is 87% of that balance.",
      whyItMatters: "Moving most of a wallet's SOL at once is how a full withdrawal looks.", toVerify: "Did someone authorize this?\nDo you recognize the destination?", isDemo: true,
    }],
    pendingApprovals: 2,
  },
};

const run = (name: string, args: Record<string, unknown> = {}, c: AgentContext = ctx) => {
  const r = runTool(c, name, args);
  assert.ok(r, `tool ${name} should exist`);
  return r!;
};

test("treasury summary adds up and separates demo data", () => {
  const t = run("get_treasury_summary", { period: "all" }).text;
  assert.match(t, /SOL received: 500 SOL/);
  assert.match(t, /SOL sent: 462 SOL/);
  assert.match(t, /Net SOL change: 38 SOL/);
  assert.match(t, /Development: 12 SOL/);
  assert.match(t, /USDC \(Devnet\): in 25000, out 0/);
  assert.match(t, /no USD value assumed/);
  assert.match(t, /Open risk alerts: 1 · Pending approvals: 2/);
  assert.match(t, /demo samples, not blockchain data/);
  assert.match(run("get_treasury_summary", { period: "week" }).text, /SOL received: 0 SOL/);
});

test("unusual activity lists all six explanation parts and avoids accusing", () => {
  const t = run("get_unusual_activity").text;
  assert.match(t, /Wallet: Reserves \(demo\)/);
  assert.match(t, /What happened: 350 SOL/);
  assert.match(t, /Evidence: .*87%/);
  assert.match(t, /Why it deserves attention/);
  assert.match(t, /What to verify: Did someone authorize this\?; Do you recognize/);
  assert.match(t, /not proof of fraud/);
  const none = runTool({ ...ctx, treasury: { ...ctx.treasury!, alerts: [] } }, "get_unusual_activity", {})!;
  assert.match(none.text, /No open risk alerts/);
  assert.match(none.text, /does not prove a wallet is safe/);
});

test("largest outgoing transfers are sorted", () => {
  const t = run("get_largest_outgoing_transfers", { period: "all" }).text;
  assert.ok(t.indexOf("350 SOL") < t.indexOf("100 SOL"));
  assert.ok(t.indexOf("100 SOL") < t.indexOf("12 SOL"));
});

test("draft payment request: valid, invalid, and over the limit", () => {
  const ok = run("draft_payment_request", { payee: "RPC Provider Ltd", amount: "450.00", purpose: "Monthly plan" });
  assert.equal(ok.proposal?.amountMinor, 45000);
  assert.equal(ok.proposal?.payee, "RPC Provider Ltd");
  assert.match(ok.text, /DRAFT/);
  assert.match(ok.text, /Nothing has been paid/);
  assert.equal(run("draft_payment_request", { payee: "X", amount: "10" }).proposal, undefined);
  assert.equal(run("draft_payment_request", { payee: "Acme", amount: "0" }).proposal, undefined);
  assert.equal(run("draft_payment_request", { payee: "Acme", amount: 450 }).proposal?.amountMinor, 45000);
  const over = run("draft_payment_request", { payee: "Acme", amount: "999999" });
  assert.equal(over.proposal, undefined);
  assert.match(over.text, /per-request limit/);
});

test("each organisation type only gets its own tools", () => {
  const business: AgentContext = { ...ctx, isWeb3: false, treasury: undefined };
  assert.equal(runTool(business, "get_treasury_summary", {}), null);
  assert.equal(runTool(ctx, "get_overdue_invoices", {}), null);
  assert.ok(toolsFor(ctx).some((t) => t.name === "draft_payment_request"));
  assert.ok(toolsFor(business).some((t) => t.name === "draft_payment_request"));
  assert.equal(TREASURY_TOOLS.length, 3);
});

test("draft requests parse from natural language", () => {
  assert.deepEqual(parseDraftRequest("Create a payment request for 450 to RPC Provider Ltd"), { amount: "450", payee: "RPC Provider Ltd" });
  assert.deepEqual(parseDraftRequest("Pay 500 to Acme"), { amount: "500", payee: "Acme" });
  assert.deepEqual(parseDraftRequest("Draft a payment of $1,250.50 for Lagos Supplies."), { amount: "1250.50", payee: "Lagos Supplies" });
  assert.equal(parseDraftRequest("How much did we pay to 3 suppliers?"), null);
  assert.equal(parseDraftRequest("Which invoices are overdue?"), null);
});

test("web3 questions route to treasury tools", () => {
  const t = (q: string) => routeQuestion(q, { web3: true })?.tool;
  assert.equal(t("Which wallets have unusual activity?"), "get_unusual_activity");
  assert.equal(t("Investigate the alert"), "get_unusual_activity");
  assert.equal(t("Generate a treasury report"), "get_treasury_summary");
  assert.equal(t("How much SOL is in our treasury?"), "get_treasury_summary");
  assert.equal(t("Show our largest outgoing transfers"), "get_largest_outgoing_transfers");
  assert.equal(t("Create a payment request for 450 to Acme Ltd"), "draft_payment_request");
  assert.equal(t("What is the weather?"), undefined);
  assert.equal(answerWithRules(ctx, "What is the weather?").answer, WEB3_HELP_TEXT);
});

test("rules mode returns the proposal so the page can save a draft", () => {
  const a = answerWithRules(ctx, "Create a payment request for 450 to RPC Provider Ltd");
  assert.equal(a.toolsUsed[0].name, "draft_payment_request");
  assert.equal(a.toolsUsed[0].proposal?.amountMinor, 45000);
});

test("OpenAI loop passes proposals through and uses the treasury tools", async () => {
  const replies: ChatMessage[] = [
    { role: "assistant", content: null, tool_calls: [
      { id: "a", type: "function", function: { name: "get_unusual_activity", arguments: "{}" } },
      { id: "b", type: "function", function: { name: "draft_payment_request", arguments: '{"payee":"Acme Ltd","amount":"75.50"}' } },
    ] },
    { role: "assistant", content: "One alert, and a draft is ready for review." },
  ];
  const r = await runAgentLoop(async () => replies.shift()!, ctx, "investigate and draft a payment");
  assert.equal(r.toolsUsed.length, 2);
  assert.equal(r.toolsUsed[1].proposal?.amountMinor, 7550);
  assert.equal(r.toolsUsed[0].proposal, undefined);
});
