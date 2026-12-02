import Link from "next/link";
import Shell from "../components/Shell";
import { db } from "@/lib/db";
import { getCurrentOrg } from "@/lib/org";
import { summarizeInvoices } from "@/lib/reports";
import { formatAmount } from "@/lib/money";

export const dynamic = "force-dynamic";

const statusStyle: Record<string, string> = {
  paid: "text-up",
  overdue: "text-down",
  partially_paid: "text-violet-soft",
  unpaid: "text-white/60",
};

export default async function InvoicesPage() {
  const org = await getCurrentOrg();
  if (!org) {
    return (
      <Shell active="Invoices">
        <p className="text-sm text-white/50">No workspace yet. Run the demo seed first.</p>
      </Shell>
    );
  }

  const invoices = await db.invoice.findMany({
    where: { orgId: org.id },
    include: { customer: true, items: true, payments: true },
    orderBy: { createdAt: "desc" },
  });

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

  return (
    <Shell active="Invoices" orgName={org.name} isDemo={org.isDemo}>
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Invoices</h2>
        <Link
          href="/invoices/new"
          className="rounded-full bg-gradient-to-r from-violet-main to-violet-deep px-4 py-2 text-sm font-medium"
        >
          New invoice
        </Link>
      </div>

      <section className="overflow-hidden rounded-2xl border border-white/5 bg-ink-900">
        <div className="grid grid-cols-4 border-b border-white/5 px-4 py-2 text-[11px] text-white/40">
          <span>Customer</span><span>Total</span><span>Balance</span><span>Status</span>
        </div>
        {summary.rows.length === 0 && <p className="p-6 text-sm text-white/40">No invoices yet.</p>}
        {summary.rows.map((r) => (
          <Link
            key={r.id}
            href={`/invoices/${r.id}`}
            className="grid grid-cols-4 items-center border-b border-white/5 px-4 py-3 text-xs"
          >
            <span>
              {r.customerName}
              <span className="block text-[10px] text-white/40">{r.number}</span>
            </span>
            <span>{formatAmount(r.totalMinor)}</span>
            <span>{formatAmount(r.balanceMinor)}</span>
            <span className={statusStyle[r.status]}>{r.status.replace("_", " ")}</span>
          </Link>
        ))}
      </section>
    </Shell>
  );
}
