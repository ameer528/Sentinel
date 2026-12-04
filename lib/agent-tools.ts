// The agent's tools. Each tool is a fixed, read-only function over the organisation's own records.
// The AI never writes SQL and never touches money. It can only call these.

import { formatAmount, sumAmounts } from "./money.ts";
import type { InvoiceRow } from "./reports.ts";
import { totalsByCategory } from "./expense-input.ts";
import { summarizeTransactions, type StoredTx } from "./treasury.ts";
import { lamportsToSol } from "./decimal.ts";
import { rawToDecimal } from "./classify.ts";
import { RULE_SUMMARY } from "./risk.ts";
import { DEFAULT_POLICY, checkLimits, validatePaymentRequest, type Policy } from "./approvals.ts";

export interface TreasuryData {
  wallets: { id: string; name: string; label: string; network: string; isDemo: boolean }[];
  txs: {
    walletName: string; direction: string; type: string; tokenMint: string | null; symbol: string | null;
    amountRaw: string; decimals: number; blockTime: Date; category: string | null; isDemo: boolean;
  }[];
  alerts: {
    walletName: string | null; severity: string; title: string; whatHappened: string; evidence: string;
    whyItMatters: string; toVerify: string; isDemo: boolean;
  }[];
  pendingApprovals: number;
}

export interface AgentContext {
  currency: string;
  now: Date;
  invoices: InvoiceRow[];
  payments: { amountMinor: number; receivedAt: Date }[];
  expenses: { category: string; description: string; amountMinor: number; incurredAt: Date }[];
  isWeb3?: boolean;
  treasury?: TreasuryData;
  policy?: Policy;
}

/** A payment the assistant prepared. It is only ever saved as a DRAFT for a human to review. */
export interface PaymentProposal { title: string; payee: string; amountMinor: number; purpose: string }

export interface ToolResult { text: string; data: unknown; proposal?: PaymentProposal }
export interface ToolDef {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  run: (ctx: AgentContext, args: Record<string, unknown>) => ToolResult;
}

export const PERIODS = ["today", "week", "month", "all"] as const;
export type Period = (typeof PERIODS)[number];
const DAY = 86_400_000;

export function parsePeriod(v: unknown, fallback: Period = "all"): Period {
  return typeof v === "string" && (PERIODS as readonly string[]).includes(v) ? (v as Period) : fallback;
}

export function periodStart(p: Period, now: Date): Date | null {
  if (p === "today") return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  if (p === "week") return new Date(now.getTime() - 7 * DAY);
  if (p === "month") return new Date(now.getTime() - 30 * DAY);
  return null;
}

export const PERIOD_LABEL: Record<Period, string> = {
  today: "today (UTC)",
  week: "the last 7 days",
  month: "the last 30 days",
  all: "all recorded time",
};

const money = (ctx: AgentContext, n: number) => `${ctx.currency} ${formatAmount(n)}`;
const ymd = (d: Date) => d.toISOString().slice(0, 10);
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const within = (d: Date, start: Date | null) => start === null || d.getTime() >= start.getTime();
const NO_ARGS = { type: "object", properties: {}, additionalProperties: false };
const PERIOD_ARG = {
  type: "object",
  properties: { period: { type: "string", enum: [...PERIODS], description: "Time window. Defaults to all." } },
  additionalProperties: false,
};

function overdueRows(ctx: AgentContext) {
  return ctx.invoices.filter((r) => r.status === "overdue");
}
const daysLate = (r: InvoiceRow, now: Date) => Math.max(1, Math.floor((now.getTime() - r.dueDate.getTime()) / DAY));

export const TOOLS: ToolDef[] = [
  {
    name: "get_overdue_invoices",
    description: "List invoices that are past their due date and not fully paid, with balances.",
    parameters: NO_ARGS,
    run(ctx) {
      const rows = overdueRows(ctx);
      if (rows.length === 0) return { text: "No invoices are overdue.", data: [] };
      const total = sumAmounts(rows.map((r) => r.balanceMinor));
      const lines = rows.map(
        (r) => `• ${r.number} · ${r.customerName}: ${money(ctx, r.balanceMinor)} (due ${ymd(r.dueDate)}, ${plural(daysLate(r, ctx.now), "day")} overdue)`,
      );
      return {
        text: `${plural(rows.length, "overdue invoice")}, ${money(ctx, total)} in total:\n${lines.join("\n")}`,
        data: rows.map((r) => ({ number: r.number, customer: r.customerName, balanceMinor: r.balanceMinor, dueDate: ymd(r.dueDate) })),
      };
    },
  },
  {
    name: "get_outstanding_by_customer",
    description: "Show how much each customer still owes across all unpaid and partly paid invoices.",
    parameters: NO_ARGS,
    run(ctx) {
      const owed = new Map<string, number>();
      for (const r of ctx.invoices) {
        if (r.balanceMinor > 0) owed.set(r.customerName, (owed.get(r.customerName) ?? 0) + r.balanceMinor);
      }
      const list = [...owed.entries()].map(([customer, balanceMinor]) => ({ customer, balanceMinor })).sort((a, b) => b.balanceMinor - a.balanceMinor);
      if (list.length === 0) return { text: "No customer owes anything right now.", data: [] };
      const total = sumAmounts(list.map((l) => l.balanceMinor));
      return {
        text: `${plural(list.length, "customer")} still owe ${money(ctx, total)}:\n${list.map((l) => `• ${l.customer}: ${money(ctx, l.balanceMinor)}`).join("\n")}`,
        data: list,
      };
    },
  },
  {
    name: "get_revenue",
    description: "Total payments received in a period. 'Revenue' here means payments recorded as received, not invoices issued.",
    parameters: PERIOD_ARG,
    run(ctx, args) {
      const period = parsePeriod(args.period);
      const start = periodStart(period, ctx.now);
      const inRange = ctx.payments.filter((p) => within(p.receivedAt, start));
      const total = sumAmounts(inRange.map((p) => p.amountMinor));
      return {
        text: `Payments received in ${PERIOD_LABEL[period]}: ${money(ctx, total)} across ${plural(inRange.length, "payment")}. (Revenue here means payments recorded as received, not invoices issued.)`,
        data: { period, totalMinor: total, count: inRange.length },
      };
    },
  },
  {
    name: "get_expenses",
    description: "Total expenses in a period, the largest individual expenses, and totals by category.",
    parameters: PERIOD_ARG,
    run(ctx, args) {
      const period = parsePeriod(args.period);
      const start = periodStart(period, ctx.now);
      const inRange = ctx.expenses.filter((e) => within(e.incurredAt, start));
      if (inRange.length === 0) return { text: `No expenses recorded for ${PERIOD_LABEL[period]}.`, data: { period, totalMinor: 0 } };
      const total = sumAmounts(inRange.map((e) => e.amountMinor));
      const largest = [...inRange].sort((a, b) => b.amountMinor - a.amountMinor).slice(0, 3);
      const cats = totalsByCategory(inRange);
      return {
        text:
          `Expenses for ${PERIOD_LABEL[period]}: ${money(ctx, total)} across ${plural(inRange.length, "expense")}.\n` +
          `Largest:\n${largest.map((e) => `• ${e.description} (${e.category}): ${money(ctx, e.amountMinor)}`).join("\n")}\n` +
          `By category:\n${cats.map((c) => `• ${c.category}: ${money(ctx, c.totalMinor)}`).join("\n")}`,
        data: { period, totalMinor: total, largest: largest.map((e) => ({ description: e.description, category: e.category, amountMinor: e.amountMinor })), byCategory: cats },
      };
    },
  },
  {
    name: "get_financial_summary",
    description: "Financial report for a period: payments received, expenses, net, plus current outstanding and overdue amounts.",
    parameters: PERIOD_ARG,
    run(ctx, args) {
      const period = parsePeriod(args.period, "week");
      const start = periodStart(period, ctx.now);
      const received = sumAmounts(ctx.payments.filter((p) => within(p.receivedAt, start)).map((p) => p.amountMinor));
      const spent = sumAmounts(ctx.expenses.filter((e) => within(e.incurredAt, start)).map((e) => e.amountMinor));
      const outstanding = sumAmounts(ctx.invoices.map((r) => r.balanceMinor));
      const overdue = overdueRows(ctx);
      const overdueTotal = sumAmounts(overdue.map((r) => r.balanceMinor));
      return {
        text:
          `Financial summary for ${PERIOD_LABEL[period]}:\n` +
          `• Payments received: ${money(ctx, received)}\n` +
          `• Expenses: ${money(ctx, spent)}\n` +
          `• Net (received minus expenses): ${money(ctx, received - spent)}\n` +
          `• Outstanding invoices today: ${money(ctx, outstanding)}\n` +
          `• Overdue: ${plural(overdue.length, "invoice")}, ${money(ctx, overdueTotal)}`,
        data: { period, receivedMinor: received, expensesMinor: spent, netMinor: received - spent, outstandingMinor: outstanding, overdueCount: overdue.length, overdueMinor: overdueTotal },
      };
    },
  },
  {
    name: "draft_payment_reminders",
    description: "Write draft payment reminder messages for every overdue invoice. Drafts only: nothing is sent.",
    parameters: NO_ARGS,
    run(ctx) {
      const rows = overdueRows(ctx);
      if (rows.length === 0) return { text: "No invoices are overdue, so no reminders are needed.", data: [] };
      const drafts = rows.map((r) => ({
        invoice: r.number,
        customer: r.customerName,
        message:
          `Hello ${r.customerName}, this is a friendly reminder that invoice ${r.number} for ${money(ctx, r.balanceMinor)} was due on ${ymd(r.dueDate)}. ` +
          `Please let us know when payment will be made, or get in touch if you have any questions. Thank you.`,
      }));
      return {
        text:
          `I prepared ${plural(drafts.length, "reminder draft")}. These are DRAFTS: nothing has been sent, and sending requires your approval.\n\n` +
          drafts.map((d) => `To ${d.customer} (${d.invoice}):\n${d.message}`).join("\n\n"),
        data: drafts,
      };
    },
  },
];

// ---------------- Treasury tools (Web3 organisations) ----------------
const NO_TREASURY: ToolResult = { text: "No treasury data is available for this workspace.", data: null };
const solText = (lamports: bigint) => `${lamports < 0n ? "-" : ""}${lamportsToSol(lamports < 0n ? -lamports : lamports)} SOL`;

function storedTxs(t: TreasuryData): StoredTx[] {
  return t.txs.map((x) => ({
    direction: x.direction, type: x.type, tokenMint: x.tokenMint, amountRaw: x.amountRaw,
    decimals: x.decimals, blockTime: x.blockTime, category: x.category,
  }));
}

export const TREASURY_TOOLS: ToolDef[] = [
  {
    name: "get_treasury_summary",
    description: "Treasury report for a period from saved transactions: SOL received and sent, spending by category, token movements, open risk alerts and pending approvals. No USD values are assumed.",
    parameters: PERIOD_ARG,
    run(ctx, args) {
      const t = ctx.treasury;
      if (!t) return NO_TREASURY;
      const period = parsePeriod(args.period, "week");
      const start = periodStart(period, ctx.now);
      const s = summarizeTransactions(storedTxs(t), start);
      const demo = t.txs.filter((x) => within(x.blockTime, start) && x.isDemo).length;
      const spending = s.spendingByCategory.length
        ? s.spendingByCategory.map((c) => `• ${c.category}: ${solText(c.lamports)}`).join("\n")
        : "• none";
      const tokens = s.tokens.length
        ? s.tokens.map((k) => `• ${k.symbol ?? `${k.mint.slice(0, 4)}…${k.mint.slice(-4)}`}: in ${rawToDecimal(k.incomingRaw, k.decimals)}, out ${rawToDecimal(k.outgoingRaw, k.decimals)}`).join("\n")
        : "• none";
      return {
        text:
          `Treasury summary for ${PERIOD_LABEL[period]} (from ${plural(s.count, "saved transaction")}):\n` +
          `• SOL received: ${solText(s.incomingLamports)}\n` +
          `• SOL sent: ${solText(s.outgoingLamports)}\n` +
          `• Net SOL change: ${solText(s.netLamports)}\n` +
          `Spending by category (SOL sent):\n${spending}\n` +
          `Token movements (quantities only, no USD value assumed):\n${tokens}\n` +
          `• Open risk alerts: ${t.alerts.length} · Pending approvals: ${t.pendingApprovals} · Wallets: ${t.wallets.length}\n` +
          `Note: this covers only transactions saved in SENTINEL (wallets must be synced for fresh data).` +
          (demo > 0 ? ` ${plural(demo, "record")} here ${demo === 1 ? "is a demo sample" : "are demo samples"}, not blockchain data.` : ""),
        data: {
          period, count: s.count, incomingLamports: s.incomingLamports.toString(), outgoingLamports: s.outgoingLamports.toString(),
          netLamports: s.netLamports.toString(), openAlerts: t.alerts.length, pendingApprovals: t.pendingApprovals,
          spendingByCategory: s.spendingByCategory.map((c) => ({ category: c.category, lamports: c.lamports.toString() })),
        },
      };
    },
  },
  {
    name: "get_unusual_activity",
    description: "List open unusual-activity alerts with what happened, the evidence, why it matters, and what to verify. Alerts are patterns worth a human look, never proof of fraud.",
    parameters: NO_ARGS,
    run(ctx) {
      const t = ctx.treasury;
      if (!t) return NO_TREASURY;
      if (t.alerts.length === 0) {
        return {
          text: `No open risk alerts. SENTINEL checks for:\n${RULE_SUMMARY.map((r) => `• ${r}`).join("\n")}\nNo alert does not prove a wallet is safe.`,
          data: [],
        };
      }
      const blocks = t.alerts.map(
        (a) =>
          `• [${a.severity}] ${a.title}${a.isDemo ? " (demo sample)" : ""}\n` +
          `  Wallet: ${a.walletName ?? "unknown"}\n  What happened: ${a.whatHappened}\n` +
          `  Evidence: ${a.evidence.split("\n").join("; ")}\n  Why it deserves attention: ${a.whyItMatters}\n` +
          `  What to verify: ${a.toVerify.split("\n").join("; ")}`,
      );
      return {
        text: `${plural(t.alerts.length, "open alert")}:\n${blocks.join("\n")}\nThese are patterns worth a human look, not proof of fraud or wrongdoing.`,
        data: t.alerts,
      };
    },
  },
  {
    name: "get_largest_outgoing_transfers",
    description: "The largest outgoing SOL transfers in a period, with wallet, category and date.",
    parameters: PERIOD_ARG,
    run(ctx, args) {
      const t = ctx.treasury;
      if (!t) return NO_TREASURY;
      const period = parsePeriod(args.period);
      const start = periodStart(period, ctx.now);
      const out = t.txs
        .filter((x) => x.tokenMint === null && x.type === "outgoing_transfer" && x.direction === "outgoing" && /^\d+$/.test(x.amountRaw) && within(x.blockTime, start))
        .sort((a, b) => (BigInt(b.amountRaw) > BigInt(a.amountRaw) ? 1 : BigInt(b.amountRaw) < BigInt(a.amountRaw) ? -1 : 0))
        .slice(0, 5);
      if (out.length === 0) return { text: `No outgoing SOL transfers saved for ${PERIOD_LABEL[period]}.`, data: [] };
      return {
        text:
          `Largest outgoing SOL transfers for ${PERIOD_LABEL[period]}:\n` +
          out.map((x) => `• ${solText(BigInt(x.amountRaw))} from ${x.walletName} on ${ymd(x.blockTime)} (${x.category ?? "Uncategorised"})${x.isDemo ? " (demo sample)" : ""}`).join("\n"),
        data: out.map((x) => ({ wallet: x.walletName, lamports: x.amountRaw, date: ymd(x.blockTime), category: x.category })),
      };
    },
  },
];

// ---------------- Draft payment request (all organisations) ----------------
export const DRAFT_PAYMENT_TOOL: ToolDef = {
  name: "draft_payment_request",
  description:
    "Prepare a DRAFT payment request when the user explicitly asks for one. It is only saved as a draft: a human must submit and approve it, and this tool never pays anyone.",
  parameters: {
    type: "object",
    properties: {
      payee: { type: "string", description: "Who is being paid." },
      amount: { type: "string", description: "Plain decimal amount in the organisation's currency, e.g. 450.00" },
      purpose: { type: "string", description: "What the payment is for (optional)." },
    },
    required: ["payee", "amount"],
    additionalProperties: false,
  },
  run(ctx, args) {
    const payee = typeof args.payee === "string" ? args.payee : "";
    const amount = typeof args.amount === "number" ? String(args.amount) : typeof args.amount === "string" ? args.amount : "";
    const purpose = typeof args.purpose === "string" ? args.purpose : "";
    const v = validatePaymentRequest({ payee, amount, purpose, reference: "" });
    if (!v.ok) return { text: `I could not prepare that request: ${v.errors.join(" ")}`, data: { errors: v.errors } };

    const problems = checkLimits({ kind: "payment", amountMinor: v.value.amountMinor }, ctx.policy ?? DEFAULT_POLICY, null);
    if (problems.length > 0) return { text: `I cannot prepare that request: ${problems.join(" ")}`, data: { errors: problems } };

    const proposal: PaymentProposal = {
      title: v.value.title,
      payee: v.value.payload.payee,
      amountMinor: v.value.amountMinor,
      purpose: v.value.payload.purpose,
    };
    return {
      text:
        `Prepared a DRAFT payment request: ${money(ctx, proposal.amountMinor)} to ${proposal.payee}. ` +
        `It is saved as a draft in the Approval centre for you to review. Nothing has been paid, and a person must submit and approve it first.`,
      data: proposal,
      proposal,
    };
  },
};

/** The tools this organisation's assistant may use. Treasury tools only for Web3 organisations. */
export function toolsFor(ctx: AgentContext): ToolDef[] {
  return ctx.isWeb3 ? [...TREASURY_TOOLS, DRAFT_PAYMENT_TOOL] : [...TOOLS, DRAFT_PAYMENT_TOOL];
}

export function runTool(ctx: AgentContext, name: string, args: Record<string, unknown>): ToolResult | null {
  const tool = toolsFor(ctx).find((t) => t.name === name);
  return tool ? tool.run(ctx, args) : null;
                        }
