import { redirect } from "next/navigation";
import { db } from "./db";
import { getCurrentOrg } from "./org";
import { summarizeInvoices } from "./reports.ts";
import { sumAmounts } from "./money.ts";

export async function loadDashboard() {
  const org = await getCurrentOrg();

  // Web3 organisations use the Treasury page as their dashboard.
  if (org.type === "web3_startup" || org.type === "dao") redirect("/treasury");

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
    isWeb3: false,
    revenueMinor: sumAmounts(payments.map((p) => p.amountMinor)),
    expensesMinor: sumAmounts(expenses.map((e) => e.amountMinor)),
    ...summary,
  };
}
