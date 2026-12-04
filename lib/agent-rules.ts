// Built-in assistant: works with no AI key. Plain keyword rules choose one of the fixed tools.

import { PERIODS, parsePeriod, runTool, type AgentContext, type PaymentProposal, type Period } from "./agent-tools.ts";

export interface ToolUse { name: string; args: Record<string, unknown>; summary: string; proposal?: PaymentProposal }
export interface AgentAnswer { answer: string; toolsUsed: ToolUse[]; mode: "rules" | "openai" }

export const HELP_TEXT =
  "I can answer these from your recorded business data:\n" +
  "• Which invoices are overdue?\n• Which customers still owe us?\n• How much did we receive this week?\n" +
  "• What are our largest expenses?\n• Generate our weekly financial report\n• Prepare payment reminders\n" +
  "• Create a payment request for 450 to Acme Ltd (saved as a draft for approval)\n\n" +
  "Treasury and wallet questions are not available in the assistant yet. Use the Wallets page for live Solana lookups.";

export const WEB3_HELP_TEXT =
  "I can answer these from your saved treasury records:\n" +
  "• Which wallets have unusual activity?\n• Generate a treasury report\n• Show our largest outgoing transfers\n" +
  "• How much SOL moved this week?\n• Create a payment request for 450 to Acme Ltd (saved as a draft for approval)\n\n" +
  "To explain a specific transaction, open the wallet in Treasury and use Sync and analyse. I only know what has been synced and saved.";

/** "Create a payment request for 450 to Acme Ltd" -> { payee: "Acme Ltd", amount: "450" } */
export function parseDraftRequest(question: string): { payee: string; amount: string } | null {
  const text = question.trim().replace(/[?.!]+$/, "");
  const m = /\b(?:draft|prepare|create|make|request|pay)\b[^0-9]{0,60}(\d[\d,]*(?:\.\d{1,2})?)\s+(?:to|for)\s+(.{2,100})$/i.exec(text);
  if (!m) return null;
  return { amount: m[1].replace(/,/g, ""), payee: m[2].trim() };
}

function detectPeriod(q: string): Period | null {
  if (/\b(today|daily)\b/.test(q)) return "today";
  if (/\b(week|weekly)\b/.test(q)) return "week";
  if (/\b(month|monthly)\b/.test(q)) return "month";
  return null;
}

export function routeQuestion(question: string, options: { web3?: boolean } = {}): { tool: string; args: Record<string, unknown> } | null {
  const q = question.toLowerCase();
  const period = detectPeriod(q);
  const draft = parseDraftRequest(question);
  if (draft) return { tool: "draft_payment_request", args: draft };
  if (options.web3) {
    if (/\b(unusual|suspicious|anomal\w*|investigate|risks?|alerts?)\b/.test(q)) return { tool: "get_unusual_activity", args: {} };
    if (/\b(largest|biggest|top)\b/.test(q) && /\b(outgoing|transfers?|sent|spending)\b/.test(q)) {
      return { tool: "get_largest_outgoing_transfers", args: { period: period ?? "all" } };
    }
    if (/\boutgoing\b/.test(q)) return { tool: "get_largest_outgoing_transfers", args: { period: period ?? "all" } };
    if (/\b(treasury|sol|usdc|balance|holdings?|report|summary|spending|spent|moved)\b/.test(q)) {
      return { tool: "get_treasury_summary", args: { period: period ?? "week" } };
    }
    return null;
  }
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
  const help = ctx.isWeb3 ? WEB3_HELP_TEXT : HELP_TEXT;
  const route = routeQuestion(question, { web3: ctx.isWeb3 === true });
  if (!route) return { answer: help, toolsUsed: [], mode: "rules" };
  const result = runTool(ctx, route.tool, route.args);
  if (!result) return { answer: help, toolsUsed: [], mode: "rules" };
  return {
    answer: result.text,
    toolsUsed: [{ name: route.tool, args: route.args, summary: result.text, proposal: result.proposal }],
    mode: "rules",
  };
}

export { PERIODS, parsePeriod };
