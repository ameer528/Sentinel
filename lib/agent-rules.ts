// Built-in assistant: works with no AI key. Plain keyword rules choose one of the fixed tools.

import { PERIODS, parsePeriod, runTool, type AgentContext, type Period } from "./agent-tools.ts";

export interface ToolUse { name: string; args: Record<string, unknown>; summary: string }
export interface AgentAnswer { answer: string; toolsUsed: ToolUse[]; mode: "rules" | "openai" }

export const HELP_TEXT =
  "I can answer these from your recorded business data:\n" +
  "• Which invoices are overdue?\n• Which customers still owe us?\n• How much did we receive this week?\n" +
  "• What are our largest expenses?\n• Generate our weekly financial report\n• Prepare payment reminders\n\n" +
  "Treasury and wallet questions are not available in the assistant yet. Use the Wallets page for live Solana lookups.";

function detectPeriod(q: string): Period | null {
  if (/\b(today|daily)\b/.test(q)) return "today";
  if (/\b(week|weekly)\b/.test(q)) return "week";
  if (/\b(month|monthly)\b/.test(q)) return "month";
  return null;
}

export function routeQuestion(question: string): { tool: string; args: Record<string, unknown> } | null {
  const q = question.toLowerCase();
  const period = detectPeriod(q);
  if (/\breminders?\b/.test(q)) return { tool: "draft_payment_reminders", args: {} };
  if (/\b(overdue|late)\b/.test(q)) return { tool: "get_overdue_invoices", args: {} };
  if (/\b(owe|owes|owed|outstanding|unpaid)\b/.test(q)) return { tool: "get_outstanding_by_customer", args: {} };
  if (/\b(report|summary|summarise|summarize)\b/.test(q)) {
    return { tool: "get_financial_summary", args: { period: period ?? "week" } };
  }
  if (/\b(expenses?|spend|spending|spent|costs?)\b/.test(q)) return { tool: "get_expenses", args: { period: period ?? "all" } };
  if (/\b(revenue|received|receive|income|sales|earned|paid|payments?)\b/.test(q)) {
    return { tool: "get_revenue", args: { period: period ?? "all" } };
  }
  return null;
}

export function answerWithRules(ctx: AgentContext, question: string): AgentAnswer {
  const route = routeQuestion(question);
  if (!route) return { answer: HELP_TEXT, toolsUsed: [], mode: "rules" };
  const result = runTool(ctx, route.tool, route.args);
  if (!result) return { answer: HELP_TEXT, toolsUsed: [], mode: "rules" };
  return { answer: result.text, toolsUsed: [{ name: route.tool, args: route.args, summary: result.text }], mode: "rules" };
}

export { PERIODS, parsePeriod };
