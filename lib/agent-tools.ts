// The agent's tools. Each tool is a fixed, read-only function over the organisation's own records.
// The AI never writes SQL and never touches money. It can only call these.

import { formatAmount, sumAmounts } from "./money.ts";
import type { InvoiceRow } from "./reports.ts";
import { totalsByCategory } from "./expense-input.ts";

export interface AgentContext {
  currency: string;
  now: Date;
  invoices: InvoiceRow[];
  payments: { amountMinor: number; receivedAt: Date }[];
  expenses: { category: string; description: string; amountMinor: number; incurredAt: Date }[];
}

export interface ToolResult { text: string; data: unknown }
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

export function runTool(ctx: AgentContext, name: string, args: Record<string, unknown>): ToolResult | null {
  const tool = TOOLS.find((t) => t.name === name);
  return tool ? tool.run(ctx, args) : null;
  }
