import { db } from "./db";
import { summarizeInvoices } from "./reports.ts";
import type { AgentContext } from "./agent-tools.ts";

/** Loads one organisation's records. Every query is limited to that organisation. */
export async function loadAgentContext(orgId: string, currency: string): Promise<AgentContext> {
  const [invoices, payments, expenses] = await Promise.all([
    db.invoice.findMany({ where: { orgId }, include: { customer: true, items: true, payments: true } }),
    db.payment.findMany({ where: { orgId }, select: { amountMinor: true, receivedAt: true } }),
    db.expense.findMany({ where: { orgId }, select: { category: true, description: true, amountMinor: true, incurredAt: true } }),
  ]);
  const now = new Date();
  const { rows } = summarizeInvoices(
    invoices.map((i) => ({
      id: i.id,
      number: i.number,
      customerName: i.customer.name,
      dueDate: i.dueDate,
      items: i.items,
      payments: i.payments,
    })),
    now,
  );
  return { currency, now, invoices: rows, payments, expenses };
                         }
