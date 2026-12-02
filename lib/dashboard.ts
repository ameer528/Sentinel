import { db } from "./db";
import { summarizeInvoices } from "./reports.ts";
import { sumAmounts } from "./money.ts";

// No login yet, so this loads the first workspace in the database.
// Login and per-user workspaces come in a later batch.
export async function loadDashboard() {
  const org = await db.organisation.findFirst({ orderBy: { createdAt: "asc" } });
  if (!org) return null;

  const [invoices, payments, expenses] = await Promise.all([
    db.invoice.findMany({
      where: { orgId: org.id },
      include: { customer: true, items: true, payments: true },
      orderBy: { issueDate: "desc" },
    }),
    db.payment.findMany({ where: { orgId: org.id } }),
    db.expense.findMany({ where: { orgId: org.id } }),
  ]);

  const summary = summarizeInvoices(
    invoices.map((i) => ({
      id: i.id,
      number: i.number,
      customerName: i.customer.name,
      dueDate: i.dueDate,
      items: i.items,
      payments: i.payments,
    })),
    new Date(),
  );

  return {
    org,
    isWeb3: org.type === "web3_startup" || org.type === "dao",
    revenueMinor: sumAmounts(payments.map((p) => p.amountMinor)),
    expensesMinor: sumAmounts(expenses.map((e) => e.amountMinor)),
    ...summary,
  };
}
