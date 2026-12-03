import test from "node:test";
import assert from "node:assert/strict";
import { TOOLS, runTool, parsePeriod, type AgentContext } from "./agent-tools.ts";
import { routeQuestion, answerWithRules, HELP_TEXT } from "./agent-rules.ts";
import { runAgentLoop, parseToolArgs, type ChatMessage } from "./openai-agent.ts";
import { askAgent } from "./agent.ts";
import type { InvoiceRow } from "./reports.ts";

const now = new Date("2026-12-03T12:00:00Z");
const DAY = 86_400_000;
const ago = (d: number) => new Date(now.getTime() - d * DAY);

const inv = (number: string, customerName: string, total: number, paid: number, due: string, status: InvoiceRow["status"]): InvoiceRow => ({
  id: number, number, customerName, dueDate: new Date(due), totalMinor: total, paidMinor: paid,
  balanceMinor: Math.max(total - paid, 0), status,
});

const ctx: AgentContext = {
  currency: "USD",
  now,
  invoices: [
    inv("DEMO-001", "Amina", 9_000_000, 9_000_000, "2026-11-20", "paid"),
    inv("DEMO-002", "Bola", 12_500_000, 5_000_000, "2026-11-20", "overdue"),
    inv("DEMO-003", "Chidi", 4_800_000, 0, "2026-12-15", "unpaid"),
  ],
  payments: [
    { amountMinor: 100_000, receivedAt: ago(1) },
    { amountMinor: 200_000, receivedAt: ago(3) },
    { amountMinor: 500_000, receivedAt: ago(10) },
  ],
  expenses: [
    { category: "Rent", description: "Shop rent", amountMinor: 8_000_000, incurredAt: ago(15) },
    { category: "Utilities", description: "Electricity", amountMinor: 1_200_000, incurredAt: ago(9) },
    { category: "Stock", description: "Restock", amountMinor: 6_500_000, incurredAt: ago(4) },
  ],
};

const run = (name: string, args: Record<string, unknown> = {}) => {
  const r = runTool(ctx, name, args);
  assert.ok(r, `tool ${name} should exist`);
  return r!;
};

test("overdue invoices", () => {
  const r = run("get_overdue_invoices");
  assert.match(r.text, /1 overdue invoice,/);
  assert.match(r.text, /USD 75,000\.00/);
  assert.match(r.text, /13 days overdue/);
});

test("outstanding by customer is sorted and exact", () => {
  const r = run("get_outstanding_by_customer");
  assert.match(r.text, /2 customers still owe USD 123,000\.00/);
  assert.equal((r.data as { customer: string }[])[0].customer, "Bola");
});

test("revenue respects the period", () => {
  assert.match(run("get_revenue", { period: "week" }).text, /USD 3,000\.00 across 2 payments/);
  assert.match(run("get_revenue", { period: "month" }).text, /USD 8,000\.00/);
  assert.match(run("get_revenue", { period: "today" }).text, /USD 0\.00 across 0 payments/);
  assert.match(run("get_revenue", {}).text, /USD 8,000\.00/);
});

test("expenses: totals, largest first, categories", () => {
  const all = run("get_expenses", { period: "all" }).text;
  assert.match(all, /USD 157,000\.00 across 3 expenses/);
  assert.ok(all.indexOf("Shop rent") < all.indexOf("Restock"));
  assert.match(run("get_expenses", { period: "week" }).text, /USD 65,000\.00 across 1 expense\./);
});

test("financial summary", () => {
  const t = run("get_financial_summary", { period: "week" }).text;
  assert.match(t, /Payments received: USD 3,000\.00/);
  assert.match(t, /Net \(received minus expenses\): USD -62,000\.00/);
  assert.match(t, /Outstanding invoices today: USD 123,000\.00/);
  assert.match(t, /Overdue: 1 invoice, USD 75,000\.00/);
});

test("reminders are drafts and say nothing was sent", () => {
  const r = run("draft_payment_reminders");
  assert.match(r.text, /DRAFTS/);
  assert.match(r.text, /nothing has been sent/);
  assert.match((r.data as { message: string }[])[0].message, /DEMO-002.*USD 75,000\.00/);
});

test("routing maps real questions to the right tool", () => {
  const t = (q: string) => routeQuestion(q)?.tool;
  assert.equal(t("Which invoices are overdue?"), "get_overdue_invoices");
  assert.equal(t("Which customers still owe us?"), "get_outstanding_by_customer");
  assert.equal(t("How much money did we receive this week?"), "get_revenue");
  assert.equal(t("How much revenue did we record today?"), "get_revenue");
  assert.equal(t("What are our largest expenses?"), "get_expenses");
  assert.equal(t("Generate our weekly financial report"), "get_financial_summary");
  assert.equal(t("Prepare payment reminders"), "draft_payment_reminders");
  assert.equal(t("What is the weather?"), undefined);
  assert.equal(t("lower the price"), undefined); // 'owe' inside 'lower' must not match
  assert.deepEqual(routeQuestion("Generate our weekly financial report")?.args, { period: "week" });
});

test("unsupported questions get an honest help message, no invented answer", () => {
  const a = answerWithRules(ctx, "How much SOL is in our treasury?");
  assert.equal(a.answer, HELP_TEXT);
  assert.equal(a.toolsUsed.length, 0);
  assert.match(HELP_TEXT, /not available in the assistant yet/);
});

test("period parsing and unknown tools are safe", () => {
  assert.equal(parsePeriod("week"), "week");
  assert.equal(parsePeriod("forever"), "all");
  assert.equal(parsePeriod(42, "month"), "month");
  assert.equal(runTool(ctx, "drop_database", {}), null);
  assert.equal(TOOLS.length, 6);
});

test("tool args parse safely", () => {
  assert.deepEqual(parseToolArgs(""), {});
  assert.deepEqual(parseToolArgs('{"period":"week"}'), { period: "week" });
  assert.equal(parseToolArgs("[1,2]"), null);
  assert.equal(parseToolArgs("not json"), null);
  assert.equal(parseToolArgs("null"), null);
});

const toolCall = (name: string, args: string, id = "call_1") => ({
  role: "assistant" as const, content: null,
  tool_calls: [{ id, type: "function" as const, function: { name, arguments: args } }],
});

test("OpenAI loop: model calls a tool, gets real data, then answers", async () => {
  const seen: ChatMessage[][] = [];
  const replies: ChatMessage[] = [
    toolCall("get_overdue_invoices", "{}"),
    { role: "assistant", content: "Bola owes USD 75,000.00 and is overdue." },
  ];
  const r = await runAgentLoop(async (m) => { seen.push(structuredClone(m)); return replies.shift()!; }, ctx, "who is late?");
  assert.equal(r.answer, "Bola owes USD 75,000.00 and is overdue.");
  assert.equal(r.toolsUsed[0].name, "get_overdue_invoices");
  const toolMsg = seen[1].find((m) => m.role === "tool");
  assert.match(toolMsg!.content!, /75,000\.00/); // the model was given real data, not made-up data
});

test("OpenAI loop: unknown tools and bad args are rejected, not executed", async () => {
  const sent: ChatMessage[][] = [];
  const replies: ChatMessage[] = [
    { role: "assistant", content: null, tool_calls: [
      { id: "a", type: "function", function: { name: "drop_database", arguments: "{}" } },
      { id: "b", type: "function", function: { name: "get_revenue", arguments: "garbage" } },
    ] },
    { role: "assistant", content: "I could not run those." },
  ];
  const r = await runAgentLoop(async (m) => { sent.push(structuredClone(m)); return replies.shift()!; }, ctx, "x");
  assert.equal(r.toolsUsed.length, 0);
  const tools = sent[1].filter((m) => m.role === "tool").map((m) => m.content);
  assert.match(tools[0]!, /Unknown tool/);
  assert.match(tools[1]!, /Invalid tool arguments/);
});

test("OpenAI loop stops after too many steps", async () => {
  await assert.rejects(runAgentLoop(async () => toolCall("get_revenue", "{}"), ctx, "x", 3), /too many steps/);
});

test("askAgent: no key means built-in mode with no scary note", async () => {
  delete process.env.OPENAI_API_KEY;
  const a = await askAgent(ctx, "Which invoices are overdue?");
  assert.equal(a.mode, "rules");
  assert.equal(a.note, null);
  assert.match(a.answer, /USD 75,000\.00/);
});

test("askAgent: if OpenAI fails it falls back AND says so", async () => {
  process.env.OPENAI_API_KEY = "test-key-not-real";
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async () => { throw new Error("network down"); }) as typeof fetch;
  try {
    const a = await askAgent(ctx, "Which invoices are overdue?");
    assert.equal(a.mode, "rules");
    assert.match(a.note ?? "", /Advanced AI \(OpenAI\) was unavailable/);
    assert.match(a.answer, /USD 75,000\.00/);
    assert.doesNotMatch(a.note ?? "", /test-key-not-real/); // the key never leaks into messages
  } finally {
    globalThis.fetch = realFetch;
    delete process.env.OPENAI_API_KEY;
  }
});
